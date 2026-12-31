// Render locally using macOS Core Image. The key stays out of shell arguments.
import AppKit
import CoreImage
import Foundation

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}
guard CommandLine.arguments.count == 3,
      let port = UInt16(CommandLine.arguments[2]), port > 0,
      CommandLine.arguments[1].range(of: "^[A-Za-z0-9.-]+$", options: .regularExpression) != nil
else { fail("请检查 PANEL_HOST 和 PORT。") }
let key = try String(contentsOfFile: ".runtime/panel-key", encoding: .utf8)
    .trimmingCharacters(in: .whitespacesAndNewlines)
guard key.range(of: "^[0-9a-f]{36}$", options: .regularExpression) != nil
else { fail("面板密钥格式不正确。") }
let link = "http://\(CommandLine.arguments[1]):\(port)/#\(key)"
guard let filter = CIFilter(name: "CIQRCodeGenerator") else { fail("无法生成二维码。") }
filter.setValue(Data(link.utf8), forKey: "inputMessage")
filter.setValue("M", forKey: "inputCorrectionLevel")
guard let symbol = filter.outputImage else { fail("二维码生成失败。") }
let bounds = symbol.extent.insetBy(dx: -4, dy: -4)
let padded = symbol.composited(over: CIImage(color: .white).cropped(to: bounds))
let image = padded.transformed(by: CGAffineTransform(scaleX: 12, y: 12))
let context = CIContext(options: [.useSoftwareRenderer: true])
guard let bitmap = context.createCGImage(image, from: image.extent),
      let png = NSBitmapImageRep(cgImage: bitmap).representation(using: .png, properties: [:])
else { fail("无法生成配对图片。") }
try png.write(to: URL(fileURLWithPath: ".runtime/pair.png"), options: .atomic)
