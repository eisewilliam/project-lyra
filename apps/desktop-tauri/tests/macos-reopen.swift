import AppKit
import ApplicationServices

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data("\(message)\n".utf8))
    exit(1)
}

func attribute(_ name: String, of element: AXUIElement) -> CFTypeRef? {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else {
        return nil
    }
    return value
}

func waitFor(_ message: String, until predicate: () -> Bool) {
    let deadline = ProcessInfo.processInfo.systemUptime + 10
    repeat {
        if predicate() { return }
        Thread.sleep(forTimeInterval: 0.1)
    } while ProcessInfo.processInfo.systemUptime < deadline
    fail(message)
}

guard (2...3).contains(CommandLine.arguments.count),
      let cycles = Int(CommandLine.arguments.dropFirst(2).first ?? "5"), cycles > 0 else {
    fail("Usage: swift tests/macos-reopen.swift /path/to/running/Lyra.app [cycles]")
}
guard AXIsProcessTrusted() else {
    fail("Run from a terminal with Accessibility access to test native Lyra windows.")
}

let bundle = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
let matches = NSWorkspace.shared.runningApplications.filter {
    $0.bundleURL?.resolvingSymlinksInPath().path == bundle.path
}
guard matches.count == 1, let app = matches.first else {
    fail("Launch exactly one instance of the given test bundle first.")
}
let application = AXUIElementCreateApplication(app.processIdentifier)
AXUIElementSetMessagingTimeout(application, 0.5)

func mainWindow() -> AXUIElement? {
    let windows = attribute(kAXWindowsAttribute, of: application) as? [AXUIElement] ?? []
    return windows.first { attribute(kAXTitleAttribute, of: $0) as? String == "Lyra" }
}

for cycle in 1...cycles {
    waitFor("Cycle \(cycle): the main window is unavailable.") { mainWindow() != nil }
    guard let window = mainWindow(),
          AXUIElementSetAttributeValue(window, kAXMinimizedAttribute as CFString, kCFBooleanTrue) == .success else {
        fail("Cycle \(cycle): could not minimize the main window.")
    }
    waitFor("Cycle \(cycle): the main window did not minimize.") {
        attribute(kAXMinimizedAttribute, of: window) as? Bool == true
    }

    let reopen = Process()
    reopen.executableURL = URL(fileURLWithPath: "/usr/bin/open")
    reopen.arguments = ["-a", bundle.path]
    let started = ProcessInfo.processInfo.systemUptime
    try reopen.run()
    reopen.waitUntilExit()
    guard reopen.terminationStatus == 0 else {
        fail("Cycle \(cycle): macOS could not reopen the test bundle.")
    }
    waitFor("Cycle \(cycle): the running app did not respond with a restored main window.") {
        guard !app.isTerminated, let restored = mainWindow() else { return false }
        return attribute(kAXMinimizedAttribute, of: restored) as? Bool == false
            && attribute(kAXMainAttribute, of: restored) as? Bool == true
    }
    let seconds = String(format: "%.2f", ProcessInfo.processInfo.systemUptime - started)
    print("Cycle \(cycle): restored the main window in \(seconds)s (PID \(app.processIdentifier)).")
}
