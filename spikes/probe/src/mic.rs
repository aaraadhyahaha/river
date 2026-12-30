//! Opens the default mic, waits `gap` seconds between runs, and prints how long the first audio took. Audio is only
//! measured (peak level), never kept.
use anyhow::Result;
use pipewire as pw;
use pw::{properties::properties, spa};
use std::cell::RefCell;
use std::rc::Rc;
use std::time::{Duration, Instant};

#[derive(Default)]
struct Seen {
    first: Option<f64>,
    first_nonzero: Option<f64>,
    samples: usize,
    chunk: usize,
    peaks: Vec<f32>,
    all: Vec<f32>,
}

pub fn run(gap: u64) -> Result<()> {
    pw::init();
    let mainloop = pw::main_loop::MainLoopRc::new(None)?;
    let context = pw::context::ContextRc::new(&mainloop, None)?;
    let core = context.connect_rc(None)?;
    for i in 0..5 {
        // the source suspends after about 5 s without a listener: odd runs start warm, even ones after the gap
        // the loop has to run meanwhile, or PipeWire never hears that the last stream closed
        let pause = Instant::now();
        while i > 0 && pause.elapsed() < Duration::from_millis(if i % 2 == 1 { 300 } else { gap * 1000 }) {
            mainloop.loop_().iterate(pw::loop_::Timeout::Finite(Duration::from_millis(10)));
        }
        let seen = Rc::new(RefCell::new(Seen::default()));
        let t = Instant::now();
        let props = properties! {
            *pw::keys::MEDIA_TYPE => "Audio", *pw::keys::MEDIA_CATEGORY => "Capture",
            *pw::keys::MEDIA_ROLE => "Communication", *pw::keys::NODE_LATENCY => "320/16000",
        };
        let stream = pw::stream::StreamBox::new(&core, "river-probe", props)?;
        let sink = seen.clone();
        let _l = stream
            .add_local_listener_with_user_data(())
            .process(move |stream, _| {
                let Some(mut b) = stream.dequeue_buffer() else { return };
                let at = t.elapsed().as_secs_f64() * 1e3;
                let Some(d) = b.datas_mut().first_mut() else { return };
                let n = d.chunk().size() as usize;
                let Some(bytes) = d.data() else { return };
                let peak = bytes[..n].chunks_exact(2).map(|c| (i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0).abs()).fold(0.0, f32::max);
                let mut s = sink.borrow_mut();
                s.all.extend(bytes[..n].chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0));
                s.first.get_or_insert(at);
                if peak > 0.0 { s.first_nonzero.get_or_insert(at); }
                s.samples += n / 2;
                s.chunk = n / 2;
                s.peaks.push(peak);
            })
            .register()?;
        let mut info = spa::param::audio::AudioInfoRaw::new();
        info.set_format(spa::param::audio::AudioFormat::S16LE);
        info.set_rate(16000);
        info.set_channels(1);
        let obj = spa::pod::Object {
            type_: spa::utils::SpaTypes::ObjectParamFormat.as_raw(),
            id: spa::param::ParamType::EnumFormat.as_raw(),
            properties: info.into(),
        };
        let bytes = spa::pod::serialize::PodSerializer::serialize(std::io::Cursor::new(Vec::new()), &spa::pod::Value::Object(obj))?.0.into_inner();
        let mut params = [spa::pod::Pod::from_bytes(&bytes).unwrap()];
        // no RT_PROCESS: the callback runs on this loop, which is all a measurement needs
        stream.connect(spa::utils::Direction::Input, None, pw::stream::StreamFlags::AUTOCONNECT | pw::stream::StreamFlags::MAP_BUFFERS, &mut params)?;
        while t.elapsed() < Duration::from_millis(900) {
            mainloop.loop_().iterate(pw::loop_::Timeout::Finite(Duration::from_millis(10)));
        }
        let s = seen.borrow();
        println!(
            "{} first buffer {:.0?} ms, first non-zero {:.0?} ms, {} samples in 900 ms, chunk {}, peaks by 100 ms {:?}",
            if i % 2 == 1 { "warm" } else { "cold" }, s.first, s.first_nonzero, s.samples, s.chunk,
            s.peaks.chunks(5).map(|c| (c.iter().cloned().fold(0.0, f32::max) * 1000.0).round() / 1000.0).collect::<Vec<_>>()
        );
        let row = |f: fn(&[f32]) -> f32| s.all.chunks(1600).map(|c| (f(c) * 1000.0).round() / 1000.0).collect::<Vec<_>>();
        let mean = |c: &[f32]| c.iter().sum::<f32>() / c.len() as f32;
        println!("   offset {:?}", row(mean));
        println!("   rms    {:?}", row(|c| { let m = c.iter().sum::<f32>() / c.len() as f32; (c.iter().map(|v| (v - m).powi(2)).sum::<f32>() / c.len() as f32).sqrt() }));
        println!("   clipped {:.2}%", 100.0 * s.all.iter().filter(|v| v.abs() > 0.99).count() as f32 / s.all.len().max(1) as f32);
    }
    Ok(())
}
