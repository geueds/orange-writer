// Draws every icon size from the artwork in logos-icones. Run by hand when the artwork changes:
// swift scripts/icons.swift
import AppKit
import SwiftUI

let artwork = "logos-icones/", output = CommandLine.arguments.dropFirst().first ?? "src/icons"
func load(_ name: String) -> CGImage {
	NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: artwork + name)))!.cgImage!
}
func draw(_ size: Int, _ body: (CGContext) -> Void) -> CGImage {
	let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
		space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
	context.interpolationQuality = .high
	body(context)
	return context.makeImage()!
}
func png(_ image: CGImage) -> Data { NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])! }
func save(_ data: Data, _ name: String) { try! data.write(to: URL(fileURLWithPath: output + "/" + name)) }

// macOS: the artwork fills Apple's rounded square, which takes 824 of 1024 points. Its last column is empty.
let mac = load("icon-macos-orange.png").cropping(to: CGRect(x: 0, y: 0, width: 1079, height: 1079))!
let master = draw(1024) { context in
	let square = CGRect(x: 100, y: 100, width: 824, height: 824)
	let shape = RoundedRectangle(cornerRadius: 185.4, style: .continuous).path(in: square).cgPath
	context.setShadow(offset: CGSize(width: 0, height: -10), blur: 20, color: CGColor(gray: 0, alpha: 0.3))
	context.beginTransparencyLayer(auxiliaryInfo: nil)
	context.addPath(shape)
	context.clip()
	context.draw(mac, in: square)
	context.endTransparencyLayer()
}
let set = FileManager.default.temporaryDirectory.appendingPathComponent("orange-\(getpid()).iconset")
try! FileManager.default.createDirectory(at: set, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
	for scale in [1, 2] {
		let image = draw(size * scale) { $0.draw(master, in: CGRect(x: 0, y: 0, width: size * scale, height: size * scale)) }
		try! png(image).write(to: set.appendingPathComponent("icon_\(size)x\(size)\(scale == 2 ? "@2x" : "").png"))
	}
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
tool.arguments = ["-c", "icns", set.path, "-o", output + "/macos.icns"]
try! tool.run()
tool.waitUntilExit()
try! FileManager.default.removeItem(at: set)

// Windows and Linux: the orange itself, without the wide empty border.
// The artwork has loose specks around it, so only what is connected to the middle stays.
func alone(_ image: CGImage) -> CGImage {
	let width = image.width, height = image.height
	let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
		space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
	context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
	let pixels = context.data!.bindMemory(to: UInt32.self, capacity: width * height)
	let bytes = context.data!.assumingMemoryBound(to: UInt8.self)
	var keep = [Bool](repeating: false, count: width * height), next = [height / 2 * width + width / 2]
	keep[next[0]] = true
	while let at = next.popLast() {
		let x = at % width
		for (near, inside) in [(at - 1, x > 0), (at + 1, x < width - 1), (at - width, at >= width), (at + width, at < width * (height - 1))]
		where inside && !keep[near] && bytes[near * 4 + 3] > 0 {
			keep[near] = true
			next.append(near)
		}
	}
	for at in keep.indices where !keep[at] { pixels[at] = 0 }
	return context.makeImage()!
}
let fruit = alone(load("icon-outros-orange-novo.png")).cropping(to: CGRect(x: 107, y: 119, width: 800, height: 800))!
func orange(_ size: Int) -> Data { png(draw(size) { $0.draw(fruit, in: CGRect(x: 0, y: 0, width: size, height: size)) }) }
save(orange(512), "icone.png")
let sizes = [16, 24, 32, 48, 64, 128, 256], images = sizes.map(orange)
func little(_ value: Int, _ bytes: Int) -> Data { Data((0..<bytes).map { UInt8((value >> (8 * $0)) & 255) }) }
var ico = little(0, 2) + little(1, 2) + little(sizes.count, 2), start = 6 + 16 * sizes.count
for (size, image) in zip(sizes, images) {
	ico += little(size & 255, 1) + little(size & 255, 1) + little(0, 2) + little(1, 2) + little(32, 2) + little(image.count, 4) + little(start, 4)
	start += image.count
}
save(images.reduce(ico, +), "icone.ico")
