// 피싱 시뮬레이터 맥 앱: 게임 주소를 여는 창
import Cocoa
import WebKit

let game = "https://korean568.github.io/fish/"
let offline = "<!doctype html><meta charset=utf-8><body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#2585ee;color:#fff;font:22px -apple-system,sans-serif;text-align:center\"><div><p style=\"font-size:60px;margin:0\">🎣</p><p>인터넷에 연결할 수 없어요.<br>연결을 확인하고 다시 눌러 주세요.</p><a href=\"\(game)\" style=\"display:inline-block;padding:10px 30px;border:4px solid #1b2440;border-radius:14px;background:#5fce5f;color:#fff;text-decoration:none\">다시 시도</a></div>"

// 게임 키를 누를 때마다 '띵' 소리가 나지 않게 한다
final class GameWindow: NSWindow {
    override func noResponder(for eventSelector: Selector) {}
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: GameWindow!
    var web: WKWebView!

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration()
        c.applicationNameForUserAgent = "Version/17.0 Safari/605.1.15 FishApp/mac-1.0"
        c.mediaTypesRequiringUserActionForPlayback = []
        if #available(macOS 12.3, *) { c.preferences.isElementFullscreenEnabled = true }
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = GameWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 720), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "피싱 시뮬레이터"
        window.minSize = NSSize(width: 480, height: 360)
        window.backgroundColor = NSColor(red: 0x25 / 255, green: 0x85 / 255, blue: 0xEE / 255, alpha: 1)
        window.collectionBehavior = .fullScreenPrimary
        window.isReleasedWhenClosed = false
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("game")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        load()
    }

    func load() { web.load(URLRequest(url: URL(string: game)!, cachePolicy: .reloadRevalidatingCacheData)) }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

    // 앱 안에서는 게임만 열고, 다른 주소는 브라우저로 보낸다
    func webView(_ v: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { return done(.cancel) }
        if u.absoluteString.hasPrefix(game) || u.absoluteString == "about:blank" { return done(.allow) }
        if u.scheme == "https", a.navigationType == .linkActivated { NSWorkspace.shared.open(u) }
        done(.cancel)
    }
    func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        if (e as NSError).code != NSURLErrorCancelled { v.loadHTMLString(offline, baseURL: nil) }
    }
    // 게임이 띄우는 알림 창과 확인 창
    func ask(_ text: String, _ buttons: [String], _ done: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = text
        buttons.forEach { a.addButton(withTitle: $0) }
        a.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
    }
    func webView(_ v: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) { ask(m, ["확인"]) { _ in done() } }
    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) { ask(m, ["확인", "취소"], done) }
    func webViewWebContentProcessDidTerminate(_ v: WKWebView) { load() }
}

func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let m = NSMenu(title: title), i = NSMenuItem()
    items.forEach(m.addItem)
    i.submenu = m
    return i
}
let app = NSApplication.shared
let full = NSMenuItem(title: "전체 화면", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
full.keyEquivalentModifierMask = [.command, .control]
let bar = NSMenu()
bar.addItem(menu("피싱 시뮬레이터", [NSMenuItem(title: "피싱 시뮬레이터 가리기", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"), .separator(), NSMenuItem(title: "피싱 시뮬레이터 종료", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")]))
bar.addItem(menu("편집", [NSMenuItem(title: "오려두기", action: #selector(NSText.cut(_:)), keyEquivalent: "x"), NSMenuItem(title: "복사하기", action: #selector(NSText.copy(_:)), keyEquivalent: "c"), NSMenuItem(title: "붙여넣기", action: #selector(NSText.paste(_:)), keyEquivalent: "v"), NSMenuItem(title: "모두 선택", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")]))
bar.addItem(menu("윈도우", [full, NSMenuItem(title: "최소화", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"), NSMenuItem(title: "닫기", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")]))
app.mainMenu = bar
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
