//! Writes spoken calculus the way it is written: "d(x, y) is equal to x dy plus y dx" becomes "d(xy) = xdy + ydx".
//! The engines hear it well but spell it out, and a hint like "xdy + ydx" makes them drop the plus. Only words next to
//! a differential (dx, dy, dt...) are touched, so ordinary sentences stay as they are.

const LETTERS: &str = "xyztuvwrspq";

fn letter(w: &str) -> bool {
    w.len() == 1 && LETTERS.contains(&w.to_lowercase())
}

/// dx, dy, dt... "do" is a word and "db" a database.
fn differential(w: &str) -> bool {
    w.to_lowercase().strip_prefix('d').is_some_and(letter)
}

/// A term such as dx, xdy, dy/dx or d(xy), once it has been put together.
fn term(w: &str) -> bool {
    w.starts_with("d(") && w.ends_with(')') || w.split('/').all(|p| differential(p) || p.len() == 3 && p.is_ascii() && letter(&p[..1]) && differential(&p[1..]))
}

/// The word without the punctuation after it, and that punctuation.
fn bare(w: &str) -> (&str, &str) {
    w.split_at(w.trim_end_matches(['.', ',', '?', '!', ';', ':']).len())
}

pub fn write(text: &str) -> String {
    let mut out: Vec<String> = vec![];
    let words: Vec<&str> = text.split(' ').collect();
    let mut i = 0;
    while i < words.len() {
        let at = |k: usize| words.get(i + k).copied().unwrap_or_default();
        let (w, end) = bare(at(0));
        let (next, next_end) = bare(at(1));
        let (third, third_end) = bare(at(2));
        // d(x, y), and "d of x, y" or "d of xy"
        let product = |a: &str, b: &str| letter(a) && letter(b);
        if (w.len() == 3 && w.is_ascii() && w.to_lowercase().starts_with("d(") && letter(&w[2..]))
            && end == "," && next.strip_suffix(')').is_some_and(letter) {
            out.push(format!("d({}{}{next_end}", w[2..].to_lowercase(), next.to_lowercase()));
            i += 2;
        } else if w.eq_ignore_ascii_case("d") && end.is_empty() && next == "of" && next_end.is_empty() && product(third, bare(at(3)).0) && matches!(third_end, "" | ",") {
            let (last, last_end) = bare(at(3));
            out.push(format!("d({}{}){last_end}", third.to_lowercase(), last.to_lowercase()));
            i += 4;
        } else if differential(w) && end.is_empty() && ["by", "over", "upon"].contains(&next) && next_end.is_empty() && differential(third) {
            out.push(format!("{}/{}{third_end}", w.to_lowercase(), third.to_lowercase()));
            i += 3;
        } else if letter(w) && end.is_empty() && differential(next) && !(["by", "over", "upon"].contains(&third) && differential(bare(at(3)).0)) {
            out.push(format!("{}{}{next_end}", w.to_lowercase(), next.to_lowercase()));
            i += 2;
        } else {
            out.push(at(0).to_string());
            i += 1;
        }
    }
    // signs, only between two terms
    let mut text = String::new();
    let mut i = 0;
    while i < out.len() {
        let sign = [(&["plus"][..], "+"), (&["minus"], "-"), (&["is", "equal", "to"], "="), (&["equals"], "=")].into_iter().find(|(said, _)| {
            i > 0 && term(&out[i - 1]) && out.get(i..i + said.len()).is_some_and(|w| w == *said) && out.get(i + said.len()).is_some_and(|w| term(bare(w).0))
        });
        if i > 0 { text.push(' '); }
        text.push_str(sign.map_or(out[i].as_str(), |s| s.1));
        i += sign.map_or(1, |s| s.0.len());
    }
    text
}

#[cfg(test)]
mod tests {
    use super::write;

    #[test]
    fn calculus() {
        for (said, written) in [
            ("d(x, y) is equal to x dy plus y dx.", "d(xy) = xdy + ydx."),
            ("D of x, y equals x dy plus y dx", "d(xy) = xdy + ydx"),
            ("Integrate x dy plus y dx over the whole path.", "Integrate xdy + ydx over the whole path."),
            ("Find dy by dx when y is equal to x squared.", "Find dy/dx when y is equal to x squared."),
            ("Then x dy by dx plus y", "Then x dy/dx plus y"),
            ("Is d(u, v), or u dv minus v du?", "Is d(uv), or udv - vdu?"),
            ("The integral of x² dx is x³/3.", "The integral of x² dx is x³/3."),
        ] { assert_eq!(write(said), written); }
    }

    #[test]
    fn everything_else_stays() {
        for t in ["", " ", "two plus two is equal to four", "What do I do by Friday?", "Call f(x, y) with d, e.", "I do, you plus me", "The db is over, dx was plus it",
            "Naïve café — “90%” → d(é, y) x é", "d(", "d(x,", "d of", "x"] { assert_eq!(write(t), t); }
    }
}
