#![windows_subsystem = "windows"]

use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

/// vite-plugin-singlefile で生成された完全単一 HTML をバイナリへ埋め込む
const GAME_HTML: &str = include_str!("../../dist/index.html");

fn main() -> wry::Result<()> {
    let event_loop = EventLoop::new();

    let window = WindowBuilder::new()
        .with_title("DROP GOLF — 窓ガラスの水滴落とし物理パターゴルフ")
        .with_inner_size(LogicalSize::new(500.0, 860.0))
        .with_min_inner_size(LogicalSize::new(360.0, 640.0))
        .build(&event_loop)
        .expect("ウィンドウの作成に失敗しました");

    let _webview = WebViewBuilder::new()
        .with_html(GAME_HTML)
        .build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}
