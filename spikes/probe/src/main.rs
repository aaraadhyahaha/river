//! River spike, step 1. `probe type`: input-method client driven by stdin. `probe mic [n]`: capture start time.
mod keys;
mod mic;
mod typing;

fn main() -> anyhow::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(String::as_str) {
        Some("type") => typing::run(),
        Some("keys") => keys::run(),
        Some("mic") => mic::run(args.get(2).and_then(|n| n.parse().ok()).unwrap_or(3)),
        _ => anyhow::bail!("usage: probe type | probe mic [gap-seconds]"),
    }
}
