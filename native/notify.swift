import AppKit
import Foundation
import UserNotifications

struct Notice: Decodable {
    let title: String
    let subtitle: String
    let body: String
    let sound: Bool
    let soundName: String
    let kind: String?
    let sessionId: String?
    let foregroundPolicy: String?
}

func shouldSuppress(_ policy: String?, _ kind: String?, _ isForeground: Bool) -> Bool {
    guard isForeground else { return false }
    if policy == "background-only" { return true }
    if policy == "important-only" { return kind == "completion" || kind == "goal-complete" }
    return false
}

final class AppDelegate: NSObject, NSApplicationDelegate, UNUserNotificationCenterDelegate {
    private let args = Array(CommandLine.arguments.dropFirst())
    private var resultURL: URL?
    private var finished = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        if args.count == 2 && ["--status", "--authorize"].contains(args[0]) {
            resultURL = URL(fileURLWithPath: args[1])
            DispatchQueue.main.asyncAfter(deadline: .now() + 120) { self.finish("授权超时") }
            if args[0] == "--authorize" {
                NSApp.setActivationPolicy(.regular)
                NSApp.activate(ignoringOtherApps: true)
                center.requestAuthorization(options: [.alert, .sound]) { _, _ in
                    self.reportStatus(center)
                }
            } else {
                reportStatus(center)
            }
        } else if args.count == 3 && args[0] == "--send" {
            resultURL = URL(fileURLWithPath: args[2])
            do {
                let notice = try JSONDecoder().decode(Notice.self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
                let foreground = NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.deepseek.dsh"
                if shouldSuppress(notice.foregroundPolicy, notice.kind, foreground) {
                    finish(nil, status: "suppressed")
                    return
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 120) { self.finish("通知授权或发送超时") }
                center.requestAuthorization(options: [.alert, .sound]) { authorized, error in
                    guard authorized, error == nil else {
                        self.finish("通知权限未打开，请在系统设置 → 通知中允许 DeepSeek Harness 通知" + (error.map { "（" + $0.localizedDescription + "）" } ?? ""))
                        return
                    }
                    let content = UNMutableNotificationContent()
                    content.title = notice.title
                    content.subtitle = notice.subtitle
                    content.body = notice.body
                    if let id = notice.sessionId, !id.isEmpty, id.count <= 300 {
                        content.userInfo = ["dshSessionId": id]
                    }
                    if notice.sound {
                        let file = (notice.soundName as NSString).deletingPathExtension
                        if Bundle.main.url(forResource: file, withExtension: "aiff") != nil {
                            content.sound = UNNotificationSound(named: UNNotificationSoundName(rawValue: file + ".aiff"))
                        } else {
                            content.sound = .default
                        }
                    }
                    let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
                    center.add(request) { error in
                        if let error = error as NSError? {
                            self.finish(error.localizedDescription + "；请检查系统设置 → 通知中的权限")
                        } else {
                            self.finish(nil, status: "sent")
                        }
                    }
                }
            } catch {
                finish(error.localizedDescription)
            }
        } else {
            // Notification Center can relaunch the helper when an old alert is clicked.
            // Opening the helper directly has the same useful behaviour.
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) {
                if !self.finished {
                    self.openHarness()
                    self.finish(nil)
                }
            }
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        DispatchQueue.main.async {
            if response.actionIdentifier == UNNotificationDefaultActionIdentifier {
                if let id = response.notification.request.content.userInfo["dshSessionId"] as? String {
                    self.queueNavigation(id)
                }
                self.openHarness()
            }
            completionHandler()
            self.finish(nil)
        }
    }

    private func queueNavigation(_ sessionId: String) {
        guard sessionId.range(of: "^[a-zA-Z0-9._:-]{1,300}$", options: .regularExpression) != nil else { return }
        let manager = FileManager.default
        let directory = manager.homeDirectoryForCurrentUser.appendingPathComponent(".dsh/macos-task-notify/navigation", isDirectory: true)
        do {
            try manager.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            let attributes = try manager.attributesOfItem(atPath: directory.path)
            guard attributes[.type] as? FileAttributeType == .typeDirectory,
                  let permissions = attributes[.posixPermissions] as? NSNumber,
                  permissions.intValue & 0o077 == 0 else { return }
            let now = Int64(Date().timeIntervalSince1970 * 1000)
            let filename = "\(now)-\(UUID().uuidString.lowercased()).json"
            let url = directory.appendingPathComponent(filename)
            let data = try JSONSerialization.data(withJSONObject: ["sessionId": sessionId, "clickedAt": now])
            try data.write(to: url, options: .atomic)
            try manager.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
        } catch {
            NSLog("[macos-task-notify] Could not queue clicked session: %@", error.localizedDescription)
        }
    }

    private func openHarness() {
        if let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.deepseek.dsh") {
            NSWorkspace.shared.openApplication(at: app, configuration: NSWorkspace.OpenConfiguration())
        }
    }

    private func reportStatus(_ center: UNUserNotificationCenter) {
        center.getNotificationSettings { settings in
            let status: String
            switch settings.authorizationStatus {
            case .notDetermined: status = "not-determined"
            case .denied: status = "denied"
            case .authorized: status = "authorized"
            case .provisional: status = "provisional"
            default: status = "unknown"
            }
            self.finish(nil, status: status)
        }
    }

    private func finish(_ error: String?, status: String = "") {
        DispatchQueue.main.async {
            guard !self.finished else { return }
            self.finished = true
            if let url = self.resultURL {
                let result = ["ok": error == nil, "error": error ?? "", "status": status] as [String: Any]
                if let data = try? JSONSerialization.data(withJSONObject: result) {
                    try? data.write(to: url, options: .atomic)
                }
            }
            // An immediate notification must be submitted to Notification Center before exit.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { NSApp.terminate(nil) }
        }
    }
}

if CommandLine.arguments.contains("--verify") {
    let bundle = Bundle.main
    guard bundle.bundleIdentifier == "com.local.dsh.macos-task-notify",
          bundle.url(forResource: "icon", withExtension: "icns") != nil else {
        fputs("Invalid notification helper bundle\n", stderr)
        exit(1)
    }
    guard shouldSuppress("important-only", "completion", true),
          !shouldSuppress("important-only", "error", true),
          shouldSuppress("background-only", "user-action", true),
          !shouldSuppress("background-only", "completion", false),
          !shouldSuppress("always", "completion", true) else { exit(2) }
    print("Native helper identity, icon and foreground policy verified")
    exit(0)
}
let delegate = AppDelegate()
let app = NSApplication.shared
app.delegate = delegate
app.run()
