// mini-you для macOS: окно с игрой внутри. Файлы игры лежат в самом приложении (Resources/game) и отдаются по своей
// схеме miniyou://game/ — без сервера и портов, поэтому адрес постоянный и прогресс (localStorage) не теряется.
import Cocoa
import WebKit
import AVFoundation
import Speech
import UniformTypeIdentifiers

let MIME = ["html": "text/html", "js": "text/javascript", "css": "text/css", "json": "application/json", "webmanifest": "application/manifest+json",
            "png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "woff": "font/woff", "woff2": "font/woff2",
            "glb": "model/gltf-binary", "fbx": "application/octet-stream", "wasm": "application/wasm"]

final class GameFiles: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.resourceURL!.appendingPathComponent("game").standardizedFileURL
    private let queue = DispatchQueue(label: "game-files", qos: .userInitiated, attributes: .concurrent)
    private var live = Set<ObjectIdentifier>() // только на главном потоке: отменённой загрузке отвечать нельзя

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        live.insert(id)
        let url = task.request.url!
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(path).standardizedFileURL
        let inside = file.path.hasPrefix(root.path + "/")
        queue.async {
            let data = inside ? try? Data(contentsOf: file, options: .mappedIfSafe) : nil
            let headers = ["Content-Type": MIME[file.pathExtension.lowercased()] ?? "application/octet-stream",
                           "Content-Length": String(data?.count ?? 0), "Cache-Control": "no-cache"]
            let answer = HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!
            DispatchQueue.main.async {
                guard self.live.remove(id) != nil else { return }
                task.didReceive(answer)
                task.didReceive(data ?? Data())
                task.didFinish()
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) { live.remove(ObjectIdentifier(task)) }
}

func hex(_ v: Int, _ a: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat(v >> 16 & 255) / 255, green: CGFloat(v >> 8 & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: a)
}

/// Кнопка окна — кнопка геймпада из игры (src/hud/Pad.tsx: те же цвета и формы, поле 20 × 20).
final class PadButton: NSView {
    enum Key { case o, sq, tri }
    let key: Key
    let action: () -> Void
    private var hover = false { didSet { needsDisplay = true } }
    private var down = false { didSet { needsDisplay = true } }

    init(_ key: Key, x: CGFloat, tip: String, action: @escaping () -> Void) {
        self.key = key
        self.action = action
        super.init(frame: NSRect(x: x, y: (GameBar.height - 20) / 2, width: 20, height: 20))
        toolTip = tip
        setAccessibilityElement(true)
        setAccessibilityRole(.button)
        setAccessibilityLabel(tip)
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect], owner: self))
    }

    required init?(coder: NSCoder) { fatalError() }
    override var isFlipped: Bool { true }
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
    override func mouseEntered(with e: NSEvent) { hover = true }
    override func mouseExited(with e: NSEvent) { hover = false }
    override func mouseDown(with e: NSEvent) { down = true }
    override func mouseUp(with e: NSEvent) {
        down = false
        if bounds.contains(convert(e.locationInWindow, from: nil)) { action() }
    }
    override func accessibilityPerformPress() -> Bool { action(); return true }

    override func draw(_ r: NSRect) {
        let disc = NSBezierPath(ovalIn: NSRect(x: 0.5, y: 0.5, width: 19, height: 19))
        NSGradient(starting: hex(hover ? 0x7a7a88 : 0x5a5a62), ending: hex(hover ? 0x34343e : 0x24242a))!.draw(in: disc, relativeCenterPosition: NSPoint(x: -0.2, y: -0.3))
        let p: NSBezierPath
        switch key {
        case .o:
            hex(0xff5a5a).setStroke()
            p = NSBezierPath(ovalIn: NSRect(x: 5.6, y: 5.6, width: 8.8, height: 8.8))
        case .sq:
            hex(0xff7ac8).setStroke()
            p = NSBezierPath(rect: NSRect(x: 6, y: 6, width: 8, height: 8))
        case .tri:
            hex(0x3fd08a).setStroke()
            p = NSBezierPath()
            p.move(to: NSPoint(x: 10, y: 5.4)); p.line(to: NSPoint(x: 14.6, y: 13.4)); p.line(to: NSPoint(x: 5.4, y: 13.4)); p.close()
        }
        p.lineWidth = 1.9
        p.lineJoinStyle = .round
        p.stroke()
        if down { hex(0, 0.35).setFill(); disc.fill() }
    }
}

/// Полоса заголовка вместо белой системной: тёмно-синяя, как меню игры, посередине — логотип с экрана загрузки.
final class GameBar: NSView {
    static let height: CGFloat = 34

    override init(frame: NSRect) {
        super.init(frame: frame)
        autoresizingMask = [.width, .minYMargin]
    }

    required init?(coder: NSCoder) { fatalError() }
    override var mouseDownCanMoveWindow: Bool { true }

    override func draw(_ r: NSRect) {
        NSGradient(colors: [hex(0x16265e), hex(0x0a1236), hex(0x03050f)])!.draw(in: bounds, angle: -90)
        hex(0x6aa8ff, 0.45).setFill()
        NSRect(x: 0, y: 0, width: bounds.width, height: 1).fill()
        let base = NSFont(name: "TrebuchetMS-Bold", size: 17) ?? .boldSystemFont(ofSize: 17)
        let glow = NSShadow()
        glow.shadowColor = hex(0x8cbeff, 0.9)
        glow.shadowBlurRadius = 9
        let text = NSAttributedString(string: "mini-you", attributes: [
            .font: NSFontManager.shared.convert(base, toHaveTrait: .italicFontMask), .foregroundColor: NSColor.white, .shadow: glow, .kern: -0.3])
        let s = text.size()
        text.draw(at: NSPoint(x: (bounds.width - s.width) / 2, y: (bounds.height - s.height) / 2 + 1))
    }
}

/// Куда сейчас идёт звук и слышен ли голос. Звук приходит на своём потоке — поэтому под замком.
final class MicFeed: @unchecked Sendable {
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var floor: Float = 1 // уровень шума комнаты: опускается сразу, поднимается медленно
    private var told = Date.distantPast

    func set(_ r: SFSpeechAudioBufferRecognitionRequest?) { lock.lock(); request = r; lock.unlock() }

    /// Передать звук распознаванию. true — слышен голос (не чаще 5 раз в секунду).
    func add(_ b: AVAudioPCMBuffer) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        request?.append(b)
        guard let d = b.floatChannelData?[0], b.frameLength > 0 else { return false }
        var sum: Float = 0
        for i in 0..<Int(b.frameLength) { sum += d[i] * d[i] }
        let level = (sum / Float(b.frameLength)).squareRoot()
        floor = min(level, floor * 1.01 + 0.000_01)
        guard level > max(0.003, floor * 3), Date().timeIntervalSince(told) > 0.2 else { return false }
        told = Date()
        return true
    }
}

/// Запись с микрофона и распознавание речи macOS: одна запись за раз, на каждую — новый AVAudioEngine.
/// Всё, кроме записи звука в запрос, — на главном потоке.
final class Dictation {
    private var id = 0
    private var engine: AVAudioEngine?
    private var rec: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let feed = MicFeed()
    private var part = 0 // macOS сама заканчивает фразу на паузе — тогда та же запись продолжается новой частью
    private var tell: ((String, String) -> Void)?
    private var said = "" // до паузы: после неё macOS иногда начинает фразу заново, с пустого места
    private var last = ""
    private var stopping = false

    func start(_ id: Int, lang: String, tell: @escaping (String, String) -> Void) -> Bool {
        end(self.id)
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)), rec.isAvailable else { return false }
        let engine = AVAudioEngine()
        let format = engine.inputNode.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { return false }
        engine.inputNode.installTap(onBus: 0, bufferSize: 2048, format: nil) { @Sendable [feed] buffer, _ in
            guard feed.add(buffer) else { return }
            DispatchQueue.main.async { if self.id == id { self.tell?("voice", "") } }
        }
        do { try engine.start() } catch {
            engine.inputNode.removeTap(onBus: 0)
            return false
        }
        (self.id, self.engine, self.rec, self.tell, said, last) = (id, engine, rec, tell, "", "")
        listen(id)
        return true
    }

    private func listen(_ id: Int) {
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        request.taskHint = .dictation
        self.request = request
        feed.set(request)
        part += 1
        let mine = part
        task = rec?.recognitionTask(with: request) { @Sendable result, error in
            let text = result?.bestTranscription.formattedString ?? ""
            let over = error != nil || result?.isFinal == true
            DispatchQueue.main.async {
                guard self.id == id, self.part == mine else { return }
                self.heard(text)
                guard over else { return }
                // запись ещё идёт, и что-то услышано — слушаем дальше; пусто или уже остановили — конец
                if self.stopping || self.last.isEmpty { return self.end(id) }
                self.said += self.last + " "
                self.last = ""
                self.listen(id)
            }
        }
    }

    private func heard(_ text: String) {
        guard !text.isEmpty, text != last else { return }
        let first = { (s: String) in s.split(separator: " ").first?.lowercased() }
        if text.count * 2 < last.count, first(text) != first(last) { said += last + " " }
        last = text
        tell?("text", said + text)
    }

    /// Последний звук ещё дописывается (0,3 с), последние слова распознаются — ждём их не дольше секунды.
    func stop(_ id: Int, drop: Bool) {
        guard id == self.id, !stopping || drop else { return }
        if drop {
            tell = nil
            return end(id)
        }
        stopping = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            guard self.id == id else { return }
            self.silence()
            self.request?.endAudio()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.end(id) }
        }
    }

    private func silence() {
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
        feed.set(nil)
    }

    private func end(_ id: Int) {
        guard id == self.id, id != 0 else { return }
        self.id = 0
        stopping = false
        silence()
        task?.cancel()
        let done = tell
        (task, request, rec, tell) = (nil, nil, nil, nil)
        done?("end", "")
    }
}

final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    var window: NSWindow!
    var web: WKWebView!
    let dictation = Dictation()

    func applicationDidFinishLaunching(_ n: Notification) {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(GameFiles(), forURLScheme: "miniyou")
        config.mediaTypesRequiringUserActionForPlayback = []
        // экономия памяти и видеокарты (замеры 24.12.2026, Mac 8 ГБ): 3D рисуется в 1,25 точки вместо 2 — надписи и
        // меню остаются чёткими; saveData — игра не подгружает заранее все комнаты: файлы и так на диске
        let lighter = """
        Object.defineProperty(window, 'devicePixelRatio', { value: Math.min(1.25, window.devicePixelRatio) });
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
        """
        // голосовой ввод: распознавание WebKit срабатывало один раз (не сообщало о конце записи) — вместо него своё
        // (Dictation ниже) под тем же именем webkitSpeechRecognition, с текстом по ходу речи
        let speech = """
        { const live = new Map(); let n = 0;
          const send = (op, r) => webkit.messageHandlers.dictation.postMessage({ op, id: r.id, lang: r.lang || 'ru-RU' });
          window.webkitSpeechRecognition = class {
            start() { this.id = ++n; live.set(this.id, this);
              send('start', this).then((ok) => { if (!ok) __dictation(this.id, 'error', '') }, () => __dictation(this.id, 'error', '')) }
            stop() { send('stop', this) }
            abort() { live.delete(this.id); send('abort', this) } };
          window.__dictation = (id, kind, text) => { const r = live.get(id); if (!r) return;
            if (kind === 'voice') return r.onvoice?.();
            if (kind === 'text') return r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: false })] });
            live.delete(id); if (kind === 'error') r.onerror?.({ error: 'not-allowed' }); r.onend?.() } }
        """
        // MINIYOU_PRE — скрипт замера (measure.sh), выполняется до загрузки игры
        for js in [lighter, speech, ProcessInfo.processInfo.environment["MINIYOU_PRE"] ?? ""] where !js.isEmpty {
            config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "dictation")
        // окно: полоса заголовка в стиле игры (GameBar) и под ней игра — 529 × 813, как в превью, где хозяйка ставила ракурс
        let size = NSRect(x: 0, y: 0, width: 529, height: 813 + GameBar.height)
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: size.width, height: size.height - GameBar.height), configuration: config)
        web.autoresizingMask = [.width, .height]
        web.uiDelegate = self
        web.navigationDelegate = self
        window = NSWindow(contentRect: size, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "mini-you"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        for b in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { window.standardWindowButton(b)?.isHidden = true }
        window.backgroundColor = .black
        window.minSize = NSSize(width: 380, height: 620)
        let content = NSView(frame: size)
        content.addSubview(web)
        content.addSubview(GameBar(frame: NSRect(x: 0, y: size.height - GameBar.height, width: size.width, height: GameBar.height)))
        window.contentView = content
        // кнопки — внутри системного заголовка: он прозрачный, но лежит поверх содержимого и забирает нажатия себе
        let host = window.standardWindowButton(.closeButton)!.superview!
        let w: NSWindow = window
        for b in [PadButton(.o, x: 12, tip: "Закрыть", action: { [weak w] in w?.close() }),
                  PadButton(.sq, x: 40, tip: "Свернуть", action: { [weak w] in w?.miniaturize(nil) }),
                  PadButton(.tri, x: 68, tip: "На весь экран", action: { [weak w] in w?.toggleFullScreen(nil) })] {
            let top = (GameBar.height - 20) / 2 // отступ от верха окна
            b.setFrameOrigin(NSPoint(x: b.frame.minX, y: host.isFlipped ? top : host.bounds.height - top - 20))
            b.autoresizingMask = host.isFlipped ? [.maxYMargin] : [.minYMargin]
            host.addSubview(b)
        }
        window.center()
        window.setFrameAutosaveName("mini-you")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        web.load(URLRequest(url: URL(string: "miniyou://game/index.html")!))
        if let out = ProcessInfo.processInfo.environment["MINIYOU_CHECK"] { check(out) }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }

    // проверка сборки: выполнить скрипт из MINIYOU_JS, снимок окна — в MINIYOU_CHECK, ответ — рядом в .txt, и выйти
    func check(_ out: String) {
        let js = ProcessInfo.processInfo.environment["MINIYOU_JS"] ?? "return document.body.innerText"
        DispatchQueue.main.asyncAfter(deadline: .now() + 6) {
            self.web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
                var text = ""
                switch result {
                case .success(let v): text = "\(v)"
                case .failure(let e): text = "ОШИБКА: \(e)"
                }
                try? text.write(toFile: out + ".txt", atomically: true, encoding: .utf8)
                if let bar = self.window.standardWindowButton(.closeButton)?.superview, let rep = bar.bitmapImageRepForCachingDisplay(in: bar.bounds) {
                    bar.cacheDisplay(in: bar.bounds, to: rep)
                    try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: out + ".bar.png"))
                }
                let small = WKSnapshotConfiguration()
                small.snapshotWidth = 230
                self.web.takeSnapshot(with: small) { image, _ in
                    if let t = image?.tiffRepresentation, let jpg = NSBitmapImageRep(data: t)?.representation(using: .jpeg, properties: [.compressionFactor: 0.6]) {
                        try? jpg.write(to: URL(fileURLWithPath: out))
                    }
                    // настоящее нажатие по «свернуть» и «закрыть» в полосе: ловит ли их окно, а не системный заголовок
                    let click = { (x: CGFloat) in
                        for t in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
                            let p = NSPoint(x: x, y: self.window.contentView!.bounds.height - GameBar.height / 2)
                            self.window.sendEvent(NSEvent.mouseEvent(with: t, location: p, modifierFlags: [], timestamp: 0, windowNumber: self.window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!)
                        }
                    }
                    click(50)
                    DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                        let mini = self.window.isMiniaturized
                        self.window.deminiaturize(nil)
                        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                            click(22)
                            try? (text + "\nсвернуть: \(mini), закрыть: \(!self.window.isVisible)").write(toFile: out + ".txt", atomically: true, encoding: .utf8)
                            NSApp.terminate(nil)
                        }
                    }
                }
            }
        }
    }

    // окна alert / confirm и выбор файла — в игре: «Стереть все данные» и загрузка сохранения
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.beginSheetModal(for: window) { _ in done() }
    }

    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = m
        a.addButton(withTitle: "OK")
        a.addButton(withTitle: "Отмена")
        a.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) }
    }

    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.beginSheetModal(for: window) { done($0 == .OK ? panel.urls : nil) }
    }

    // микрофон у поля имени — только своим страницам, дальше спросит сама macOS
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler done: @escaping (WKPermissionDecision) -> Void) {
        done(o.protocol == "miniyou" && type == .microphone ? .grant : .deny)
    }

    /// Команды голосового ввода из игры: start (с разрешениями; запрещены — подсказка, где включить), stop, abort.
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let q = m.body as? [String: Any], let op = q["op"] as? String, let id = q["id"] as? Int else { return reply(false, nil) }
        if op != "start" {
            dictation.stop(id, drop: op == "abort")
            return reply(true, nil)
        }
        let lang = q["lang"] as? String ?? "ru-RU"
        SFSpeechRecognizer.requestAuthorization { @Sendable speech in
            AVCaptureDevice.requestAccess(for: .audio) { @Sendable mic in
                DispatchQueue.main.async {
                    guard mic && speech == .authorized else {
                        reply(false, nil)
                        return self.explainDictation(mic: mic)
                    }
                    reply(self.dictation.start(id, lang: lang) { [weak self] kind, text in
                        let json = String(data: try! JSONSerialization.data(withJSONObject: [kind, text]), encoding: .utf8)!
                        self?.web.evaluateJavaScript("__dictation(\(id), ...\(json))")
                    }, nil)
                }
            }
        }
    }

    func explainDictation(mic: Bool) {
        let a = NSAlert()
        a.messageText = "Голосовой ввод выключен"
        a.informativeText = "Разреши mini-you " + (mic ? "распознавание речи" : "микрофон") + " в Системных настройках → Конфиденциальность и безопасность."
        a.addButton(withTitle: "Открыть настройки")
        a.addButton(withTitle: "Не сейчас")
        a.beginSheetModal(for: window) { answer in
            guard answer == .alertFirstButtonReturn else { return }
            NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?" + (mic ? "Privacy_SpeechRecognition" : "Privacy_Microphone"))!)
        }
    }

    // сохранение данных игры в файл
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        done(a.shouldPerformDownload ? .download : .allow)
    }

    func webView(_ w: WKWebView, navigationAction a: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }

    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename name: String, completionHandler done: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { answer in
            guard answer == .OK, let url = panel.url else { return done(nil) }
            try? FileManager.default.removeItem(at: url) // замену уже подтвердили в окне сохранения
            done(url)
        }
    }
}

func menu() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [(String, Selector, String)]) {
        let holder = NSMenuItem()
        let m = NSMenu(title: title)
        for (t, s, k) in items { m.addItem(withTitle: t, action: s, keyEquivalent: k) }
        holder.submenu = m
        bar.addItem(holder)
    }
    add("mini-you", [("Скрыть", #selector(NSApplication.hide(_:)), "h"), ("Завершить mini-you", #selector(NSApplication.terminate(_:)), "q")])
    add("Правка", [("Вырезать", #selector(NSText.cut(_:)), "x"), ("Копировать", #selector(NSText.copy(_:)), "c"), ("Вставить", #selector(NSText.paste(_:)), "v"), ("Выбрать всё", #selector(NSText.selectAll(_:)), "a")])
    add("Окно", [("Закрыть", #selector(NSWindow.performClose(_:)), "w"), ("Свернуть", #selector(NSWindow.performMiniaturize(_:)), "m")])
    return bar
}

let delegate = App()
NSApplication.shared.delegate = delegate
NSApp.setActivationPolicy(.regular)
NSApp.mainMenu = menu()
NSApp.run()
