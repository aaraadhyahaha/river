//! Writes spoken chemistry the way it is written: "2H2 plus O2 gives 2H2O" becomes "2H₂ + O₂ → 2H₂O".
//! AssemblyAI knows formulas, but writes them flat (SO4 2-), and its final text leaves out a plus between two of them:
//! "Zn plus CuSO4" comes as "Zn CuSO4", "H2 plus O2" even as "H2O2". Its live guesses still have it, see `restore`.
//! Names like S3, F5, P2P or h2 (a heading) look like formulas too, so those need other chemistry around them.

const ELEMENTS: &str = " H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm ";
/// Surely chemistry, also alone in a sentence. Those without a digit can stand next to a plus.
const KNOWN: &str = " H2O H2O2 CO2 SO2 SO3 NO2 N2O N2O4 N2O5 N2O3 P2O5 P4O10 P4O6 NH3 NH4 H3O CH4 PH3 H2S CS2 SiO2 MnO2 TiO2 PbO2 ClO2 Cl2O7 OF2 O2F2 \
H2SO4 H2SO3 HNO3 HNO2 H3PO4 H3PO3 H3PO2 H2CO3 HClO4 HClO3 HClO2 H2S2O7 H2S2O8 H3BO3 HBF4 B2H6 NaBH4 LiAlH4 SO4 SO3 CO3 HCO3 NO3 PO4 ClO3 ClO4 MnO4 CrO4 Cr2O7 S2O3 S4O6 C2O4 \
KMnO4 K2MnO4 K2Cr2O7 K2CrO4 KNO3 KClO3 KClO4 KIO3 K2SO4 K2CO3 KO2 KHF2 Na2SO4 Na2SO3 Na2S2O3 Na2CO3 NaHCO3 NaNO3 NaNO2 NaN3 Na2O2 Na2O Na3PO4 NaH2PO4 NH4Cl NH4NO3 NH4OH NaClO3 \
CaCO3 CaCl2 CaSO4 CaF2 CaC2 CaH2 MgCl2 MgSO4 MgCO3 BaCl2 BaSO4 BaCO3 BaO2 AlCl3 Al2O3 Al2Cl6 BF3 BCl3 SiCl4 SiF4 CCl4 CHCl3 CH2Cl2 PCl3 PCl5 POCl3 SOCl2 SO2Cl2 SF4 SF6 COCl2 NCl3 NF3 \
FeCl2 FeCl3 FeSO4 Fe2O3 Fe3O4 FeS2 CuSO4 CuCl2 Cu2O Cu2Cl2 ZnSO4 ZnCl2 ZnCO3 AgNO3 Ag2O Ag2S PbSO4 PbCl2 PbI2 HgCl2 Hg2Cl2 NiCl2 CoCl2 CrCl3 Cr2O3 CrO3 CrO5 MnCl2 MnSO4 TiCl4 TiCl3 V2O5 VO2 SnCl2 SnCl4 \
XeF2 XeF4 XeF6 XeO3 XeOF4 XeOF2 XeO2F2 ClF3 BrF3 BrF5 IF7 IF5 ICl2 I3 K2 HCl HBr HF HI HCN HOCl NaOH KOH NaCl NaBr KCl KBr KI AgCl AgBr AgI CaO MgO ZnO CuO FeO MnO NiO PbO ZnS CuS PbS CdS FeS HgS HgO LiF NaF CN SCN CO NO OH \
Zn Cu Fe Na Mg Al Ag Ca Pb Ni Hg Sn Li Cr Mn Co Pt Pd Au Ba Sr Br Cl Si K C S P ";
/// Chemistry only next to chemistry: H2 is also a heading, F2 a key.
const PLAIN: &str = " H2 N2 O2 O3 F2 Cl2 Br2 I2 P4 S8 ";
const ABOUT: [&str; 47] = ["react", "ion", "ions", "ionic", "acid", "acidic", "base", "basic", "bond", "bonds", "molecul", "compound", "solution", "equilibrium", "electron", "electrons", "oxid", "reduc", "gas", "gases", "mole", "moles", "molar", "orbital",
    "hybrid", "chemi", "ligand", "cathode", "anode", "electrol", "catalyst", "titrat", "salt", "benzene", "cation", "anion", "carbon", "hydrogen", "oxygen", "nitrogen", "chlor", "sulf", "paramagnetic", "diamagnetic", "enthalpy", "lattice", "precipitat"];
/// Not formulas, whatever is around them.
const NEVER: &str = " SN1 SN2 Sn1 Sn2 P2P B2B W3C USB2 USB3 PS2 PS3 PS4 PS5 CO1 CO3+ COP28 I18N SP2 SP3 ";
/// Cations with one charge, so that "Na+ Cl-" isn't a sum but "ZnSO4+ Cu" is.
const PLUS_ONE: &str = " H Li Na K Rb Cs Ag Cu Tl NH4 H3O NO NO2 CH3 ";
const METALS: &str = " Co Fe Ni Cr Cu Pt Ag Zn Mn Pd Au Ti V Ru Rh Ir Hg Cd Al ";

fn has(list: &str, w: &str) -> bool {
    !w.is_empty() && !w.contains(' ') && list.contains(&format!(" {w} "))
}

fn small(digits: &str, up: bool) -> String {
    let to: Vec<char> = if up { "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻" } else { "₀₁₂₃₄₅₆₇₈₉₊₋" }.chars().collect();
    digits.chars().map(|c| "0123456789+-".find(c).map_or(c, |i| to[i])).collect()
}

/// H₂O and SO₄²⁻ as H2O and SO42-: the engine writes some like that by itself.
fn flat(w: &str) -> String {
    let find = |c: char, set: &str| set.chars().position(|x| x == c).map(|i| "0123456789+-".as_bytes()[i] as char);
    w.chars().map(|c| find(c, "₀₁₂₃₄₅₆₇₈₉₊₋").or(find(c, "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻")).unwrap_or(if c == '−' { '-' } else { c })).collect()
}

#[derive(Clone, Debug, Default, PartialEq)]
struct Formula {
    times: String,
    body: String,
    charge: String,
    /// (aq) and the like
    state: String,
    sure: bool,
}

/// Compounds that don't exist, and what was said.
const MISHEARD: [(&str, &str); 4] = [("NOH", "NaOH"), ("N2SO4", "Na2SO4"), ("N2CO3", "Na2CO3"), ("GCl", "AgCl")];

/// The elements in a formula and how often each is there, or None if it isn't made of elements.
fn atoms(body: &str) -> Option<Vec<(String, u32)>> {
    let b: Vec<char> = body.chars().collect();
    let mut open: Vec<Vec<(String, u32)>> = vec![vec![]];
    let mut i = 0;
    while i < b.len() {
        let mut group = match b[i] {
            '(' | '[' => { open.push(vec![]); i += 1; continue }
            ')' | ']' => { i += 1; if open.len() < 2 { return None } open.pop()? }
            _ => {
                let two: String = b[i..].iter().take(2).collect();
                let e = if has(ELEMENTS, &two) { two } else { b[i].to_string() };
                if !has(ELEMENTS, &e) { return None; }
                i += e.len();
                vec![(e, 1)]
            }
        };
        let from = i;
        while i < b.len() && b[i].is_ascii_digit() { i += 1; }
        let n: String = b[from..i].iter().collect();
        if n.starts_with('0') || n.len() > 2 { return None; }
        let n = n.parse().unwrap_or(1);
        group.iter_mut().for_each(|g| g.1 *= n);
        open.last_mut()?.extend(group);
    }
    if open.len() != 1 || open[0].is_empty() { return None; }
    let mut all: Vec<(String, u32)> = vec![];
    for (e, n) in open.remove(0) {
        match all.iter_mut().find(|a| a.0 == e) { Some(a) => a.1 += n, None => all.push((e, n)) }
    }
    Some(all)
}

/// Reads "2H2O", "Fe2+", "SO42-", "kmno4".
fn formula(w: &str) -> Option<Formula> {
    let w = flat(w);
    if let Some(state) = ["(s)", "(l)", "(g)", "(aq)"].iter().find(|s| w.ends_with(*s)) {
        return formula(&w[..w.len() - state.len()]).filter(|f| f.state.is_empty()).map(|f| Formula { state: state.to_string(), sure: true, ..f });
    }
    let rest = w.trim_start_matches(|c: char| c.is_ascii_digit());
    if !w.is_ascii() || has(NEVER, rest) { return None; }
    let times = &w[..w.len() - rest.len()];
    if times.len() > 2 || times.starts_with('0') { return None; }
    let (mut body, mut charge) = (rest.to_string(), String::new());
    if let Some(sign) = rest.chars().last().filter(|c| "+-".contains(*c)) {
        body.pop();
        let bare = body.trim_end_matches(|c: char| c.is_ascii_digit()).to_string();
        let digits = &body[bare.len()..];
        let one = has(ELEMENTS, &bare);
        // "Ti-" is half of a word that was started again
        if sign == '-' && one && digits.is_empty() && !has(" H F Cl Br I ", &bare) { return None; }
        // O2+ and I3- are molecules with a charge, Fe2+ is one atom with two
        let molecule = has(" H N O F Cl Br I He C ", &bare) && sign == '+' || bare == "I";
        let own = match digits.len() { 0 => 0, 1 => (one && !molecule) as usize, _ => 1 };
        charge = format!("{}{sign}", &digits[digits.len() - own..]);
        body = format!("{bare}{}", &digits[..digits.len() - own]);
    }
    if body.is_empty() || !body.chars().all(|c| c.is_ascii_alphanumeric() || "()[]".contains(c)) { return None; }
    if let Some(m) = MISHEARD.iter().find(|m| m.0 == body) { body = m.1.into(); }
    let digit = body.contains(|c: char| c.is_ascii_digit());
    if !has(KNOWN, &body) && digit {
        // "KmnO4", "nh3" and "Co2", unless it could be two things
        let same = |list: &'static str| list.split(' ').filter(|k| k.eq_ignore_ascii_case(&body)).collect::<Vec<_>>();
        if let [k] = [same(KNOWN), same(PLAIN)].concat()[..] { body = k.to_string(); }
    }
    let all = atoms(&body)?;
    let word = has(" I He As At In No Be Am Os ", &body);
    let sure = has(KNOWN, &body) && (body.len() > 1 && digit) && !has(" K2 I3 ", &body)
        || has(KNOWN, &body) && all.len() > 1 && body.contains(|c: char| c.is_ascii_lowercase())
        || digit && all.len() > 1 && (body.contains("CH") || body.contains(')') || body.starts_with(|c| c == 'C') && body[1..].trim_start_matches(|c: char| c.is_ascii_digit()).starts_with('H') || body.contains(|c: char| c.is_ascii_lowercase()))
        || !charge.is_empty() && !word && (body.len() > 1 || charge.len() > 1 && charge.ends_with('+') && body != "C" && body != "B");
    let maybe = digit && (all.len() > 1 || has(PLAIN, &body)) || !charge.is_empty() && !word || has(KNOWN, &body);
    (sure || maybe).then(|| Formula { times: times.into(), body, charge, state: String::new(), sure })
}

impl Formula {
    fn write(&self) -> String {
        let mut b = self.body.clone();
        // ferrocyanide and the like: K4FeCN6
        if let Some((a, n)) = b.split_once("CN").filter(|(a, n)| a.ends_with("Fe") && !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())) {
            b = format!("{a}(CN){n}");
        }
        // a complex goes in square brackets when it has a charge or a counter-ion: [Co(NH3)6]3+, K4[Fe(CN)6]
        if !b.contains('[') && let Some(p) = b.find('(') {
            let metal = METALS.split(' ').filter(|m| !m.is_empty() && b[..p].ends_with(m)).max_by_key(|m| m.len());
            if let Some(m) = metal && b.ends_with(|c: char| c.is_ascii_digit()) && !["(OH)", "(NO3)", "(SO4)", "(PO4)"].iter().any(|l| b.contains(l)) {
                let from = p - m.len();
                if !self.charge.is_empty() || from > 0 && b[..from].chars().next().is_some_and(|c| "KN".contains(c)) { b = format!("{}[{}]", &b[..from], &b[from..]); }
            }
        }
        format!("{}{}{}{}", self.times, small(&b, false), small(&self.charge, true), self.state)
    }
}

/// "[H+]" and "CH3-CH2-OH".
fn built(w: &str) -> Option<String> {
    let (w, end) = bare(w);
    if let Some(inside) = w.strip_prefix('[').and_then(|w| w.strip_suffix(']')) { return formula(inside).filter(|f| f.times.is_empty()).map(|f| format!("[{}]{end}", f.write())); }
    let parts: Vec<&str> = w.split_inclusive(['-', '=', '≡']).collect();
    if parts.len() < 2 || !w.contains("CH") || !w.contains(|c: char| c.is_ascii_digit()) { return None; }
    let all: Option<String> = parts.iter().map(|p| {
        let group = p.trim_end_matches(['-', '=', '≡']);
        (group.starts_with(|c: char| c.is_ascii_uppercase()) && atoms(group).is_some()).then(|| small(group, false) + &p[group.len()..])
    }).collect();
    all.map(|a| a + end)
}

/// The word without the punctuation after it, and that punctuation.
fn bare(w: &str) -> (&str, &str) {
    w.split_at(w.trim_end_matches(['.', ',', '?', '!', ';', ':']).len())
}

/// "N2+3H2", "8H++5" and "ZnSO4+ Cu" as words of their own, and "SO4 2-" as one.
fn words(text: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    let all: Vec<&str> = text.split(' ').collect();
    let term = |w: &str| formula(bare(w).0).is_some() || w.chars().all(|c| c.is_ascii_digit()) && !w.is_empty();
    // "3 H2" next to a sign or another formula is 3H2
    let mut all: Vec<String> = all.into_iter().map(String::from).collect();
    let mut i = 0;
    while i + 1 < all.len() {
        let number = (1..3).contains(&all[i].len()) && all[i].chars().all(|c| c.is_ascii_digit()) && !all[i].starts_with('0');
        let is = |w: Option<&String>| w.is_some_and(|w| formula(w).is_some() || ["plus", "+", "arrow", "→", "⇌", "gives", "yields"].contains(&w.as_str()));
        if number && formula(bare(&all[i + 1]).0).is_some_and(|f| f.times.is_empty()) && (i > 0 && is(all.get(i - 1)) || is(all.get(i + 2))) {
            let n = all.remove(i);
            all[i].insert_str(0, &n);
        }
        i += 1;
    }
    for (i, w) in all.iter().enumerate() {
        let f = flat(w);
        let mut parts: Vec<String> = vec![];
        let mut from = 0;
        for (at, _) in f.match_indices('+') {
            let (left, right) = (&f[from..at], &f[at + 1..]);
            if at < from || left.is_empty() || !right.starts_with(|c: char| c.is_ascii_alphanumeric()) { continue; }
            let left = left.to_string();
            if formula(&left).is_some() && (term(right) || right.contains('+')) { parts.extend([left, "+".into()]); from = at + 1; }
        }
        if parts.is_empty() {
            let (b, end) = bare(&f);
            let charge = b.len() == 2 && b.starts_with(|c| ('1'..='4').contains(&c)) && b.ends_with(['+', '-']);
            if charge && let Some(last) = out.last_mut() && formula(last).is_some_and(|l| l.charge.is_empty() && (l.sure || l.body.len() < 3)) {
                last.push_str(&format!("\u{1}{b}{end}"));
                continue;
            }
            // "Cu2++ 2 electrons", or one charge on what never has one, before another formula: a sum
            let more = all.get(i + 1).is_some_and(|n| formula(bare(n).0).is_some()) || all.get(i + 2).is_some_and(|n| bare(n).0 == "electrons") && term(&all[i + 1]);
            if end.is_empty() && more && let Some(l) = b.strip_suffix('+')
                && (l.ends_with('+') && formula(l).is_some() || formula(b).is_some_and(|x| x.charge == "+" && x.body.len() > 1 && !has(PLUS_ONE, &x.body))) {
                out.extend([l.to_string(), "+".into()]);
                continue;
            }
            out.push(w.to_string());
        } else {
            out.extend(parts);
            out.push(f[from..].to_string());
        }
    }
    out
}

/// A word that may be a formula with its charge joined to it.
fn read(w: &str) -> Option<Formula> {
    match w.split_once('\u{1}') {
        Some((f, charge)) => formula(f).map(|f| Formula { charge: charge.into(), sure: true, ..f }),
        None => formula(w),
    }
}

#[derive(Clone, Debug, PartialEq)]
enum Sign { Plus, Gives, Arrow, Both }

/// A sign at the start of `w`, and how many words it takes.
fn sign(w: &[String]) -> Option<(Sign, usize)> {
    let at = |i: usize| w.get(i).map(|w| w.to_lowercase()).unwrap_or_default();
    Some(match (at(0).as_str(), at(1).as_str()) {
        ("double" | "reversible" | "equilibrium" | "two-way", "arrow") => (Sign::Both, 2),
        ("right" | "forward" | "reaction", "arrow") => (Sign::Arrow, 2),
        ("plus" | "+", _) => (Sign::Plus, 1),
        ("arrow" | "→" | "->" | "⟶", _) => (Sign::Arrow, 1),
        ("⇌" | "<=>" | "↔", _) => (Sign::Both, 1),
        ("gives" | "give" | "yields" | "yield", _) => (Sign::Gives, 1),
        _ => return None,
    })
}

/// Both sides have the same atoms and the same charge. `at`: the first term of the right side.
fn balanced(terms: &[Formula], at: usize) -> bool {
    let mut sum: Vec<(String, i64)> = vec![];
    for (i, t) in terms.iter().enumerate() {
        let n = t.times.parse::<i64>().unwrap_or(1) * if i < at { 1 } else { -1 };
        for (e, k) in atoms(&t.body).unwrap_or_default() {
            match sum.iter_mut().find(|s| s.0 == e) { Some(s) => s.1 += n * k as i64, None => sum.push((e, n * k as i64)) }
        }
    }
    sum.iter().all(|s| s.1 == 0)
}

pub fn write(text: &str) -> String {
    let w = words(text);
    let read: Vec<Option<Formula>> = w.iter().map(|w| read(bare(w).0)).collect();
    let plain = |w: &&String| has(PLAIN, bare(w).0.trim_start_matches(|c: char| c.is_ascii_digit()));
    let mut kinds: Vec<&String> = w.iter().filter(plain).collect();
    kinds.sort();
    kinds.dedup();
    let about = kinds.len() > 1 || read.iter().flatten().any(|f| f.sure) || w.iter().any(|w| built(w).is_some())
        || w.iter().any(|w| { let l = bare(w).0.to_lowercase(); ABOUT.iter().any(|a| if a.len() > 4 { l.starts_with(a) } else { l == *a }) });
    if !about { return units(&w); }

    let mut out: Vec<String> = vec![];
    let mut i = 0;
    while i < w.len() {
        // a chain of formulas: with signs between them, or nothing where the engine lost one
        let (mut terms, mut shown, mut signs) = (vec![], vec![], vec![]);
        let mut j = i;
        let mut end = "";
        loop {
            let electrons = w.get(j + 1).map(|n| bare(n)).filter(|n| n.0 == "electrons" && !terms.is_empty() && w[j].chars().all(|c| c.is_ascii_digit()));
            if let Some((_, e)) = electrons {
                terms.push(Formula::default());
                shown.push(format!("{}e⁻", w[j]));
                (end, j) = (e, j + 2);
            } else if let Some(Some(f)) = read.get(j) {
                terms.push(f.clone());
                shown.push(f.write());
                (end, j) = (bare(&w[j]).1, j + 1);
            } else { break }
            if !end.is_empty() { break; }
            let s = sign(&w[j..]);
            let next = j + s.as_ref().map_or(0, |s| s.1);
            let more = read.get(next).is_some_and(|r| r.is_some()) || w.get(next + 1).is_some_and(|n| bare(n).0 == "electrons" && w[next].chars().all(|c| c.is_ascii_digit()));
            if !more { break; }
            signs.push(s.map(|s| s.0));
            j = next;
        }
        if terms.is_empty() {
            out.push(built(&w[i]).unwrap_or(w[i].clone()));
            i += 1;
            continue;
        }
        let side = |s: &Option<Sign>| matches!(s, Some(Sign::Gives | Sign::Arrow | Sign::Both));
        // an arrow can get lost as well. The atoms tell where it was
        if !signs.iter().any(side) && signs.contains(&None) && signs.len() > 1
            && let Some(k) = (0..signs.len()).find(|k| signs[*k].is_none() && balanced(&terms, k + 1)) { signs[k] = Some(Sign::Arrow); }
        let equation = signs.iter().any(side);
        let sum = signs.len() > 1 || terms.iter().any(|t| !t.times.is_empty());
        // without a relation, "5 electrons" is just a number of them
        if !equation && shown.iter().any(|s| s.ends_with("e⁻")) && !signs.contains(&Some(Sign::Plus)) {
            out.push(shown[0].clone() + if terms.len() == 1 { end } else { "" });
            i += 1;
            continue;
        }
        let mut s = shown[0].clone();
        for (k, sign) in signs.iter().enumerate() {
            s += match sign {
                Some(Sign::Plus) => " + ",
                None => if equation { " + " } else { " " },
                Some(Sign::Gives) => if sum { " → " } else { " gives " },
                Some(Sign::Arrow) => " → ",
                Some(Sign::Both) => " ⇌ ",
            };
            s += &shown[k + 1];
        }
        out.push(s + end);
        i = j;
    }
    units(&out)
}

/// ΔG°, sp³, 3d⁵ 4s¹, 1.8 × 10⁻¹⁰, 25°C, α-D-glucose.
fn units(w: &[String]) -> String {
    let w: Vec<String> = w.iter().map(|w| w.replace('\u{1}', " ")).collect();
    let mut out: Vec<String> = vec![];
    let low = |i: usize| w.get(i).map(|w| bare(w).0.to_lowercase()).unwrap_or_default();
    let number = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit() || c == '.' || c == ',') && s.starts_with(|c: char| c.is_ascii_digit());
    let shell = |s: &str| { let b = s.as_bytes(); (3..=4).contains(&b.len()) && (b'1'..=b'7').contains(&b[0]) && b"spdfSPDF".contains(&b[1]) && b[2..].iter().all(u8::is_ascii_digit) && b[2] != b'0' && s[2..].parse::<u8>().is_ok_and(|n| n <= 14) };
    let hybrid = |s: &str| ["sp", "sp2", "sp3", "dsp2", "sp3d", "sp3d2", "sp3d3", "d2sp3"].contains(&s);
    let near_hybrid = (0..w.len()).any(|i| low(i).contains("hybrid"));
    let mut i = 0;
    while i < w.len() {
        let (b, end) = bare(&w[i]);
        let l = b.to_lowercase();
        let quantity = |s: &str| ["G", "H", "S", "U", "E", "T", "V", "P", "n", "Hf", "Hvap", "Hfus"].contains(&s);
        // delta G naught, T delta S
        let next = w.get(i + 1).map(|n| bare(n)).unwrap_or_default();
        if l == "delta" && end.is_empty() && quantity(next.0) {
            let t = if out.last().is_some_and(|o| o == "T") && next.0 == "S" { out.pop().unwrap() } else { String::new() };
            out.push(format!("{t}Δ{}{}", next.0, next.1));
            i += 2;
        } else if ["naught", "nought", "not"].contains(&l.as_str()) && out.last().is_some_and(|o| o.starts_with('Δ') && !o.contains('°') && bare(o).1.is_empty() || l != "not" && (o == "E" || o == "nFE" || o == "-nFE")) {
            out.last_mut().unwrap().push_str(&format!("°{end}"));
            i += 1;
            if end.is_empty() && out.last().unwrap().ends_with("E°") && ["cell", "cathode", "anode"].contains(&low(i).as_str()) { out.last_mut().unwrap().push_str(&w[i]); i += 1; }
        } else if shell(b) && (b.contains(['d', 'f']) || (i > 0 && shell(bare(&w[i - 1]).0)) || shell(next.0)) {
            out.push(format!("{}{}{end}", b[..2].to_lowercase(), small(&b[2..], true)));
            i += 1;
        } else if hybrid(&l) && (near_hybrid || l == b && l.len() > 2 && l != "sp") {
            out.push(l.chars().map(|c| if c.is_ascii_digit() { small(&c.to_string(), true) } else { c.to_string() }).collect::<String>() + end);
            i += 1;
        } else if (b == "10" || b == "10^") && end.is_empty() && let Some((p, used)) = power(&w[i + 1..]) {
            // 1.8 into 10 to the power minus 10
            if out.last().is_some_and(|o| ["into", "times", "x", "×", "*"].contains(&o.as_str())) && out.len() > 1 && number(&out[out.len() - 2]) { *out.last_mut().unwrap() = "×".into(); }
            let (n, end) = bare(&p);
            out.push(format!("10{}{end}", small(n, true)));
            i += 1 + used;
        } else if number(b) && end.is_empty() && ["degree", "degrees"].contains(&low(i + 1).as_str()) && ["celsius", "centigrade"].contains(&low(i + 2).as_str()) && next.1.is_empty() {
            out.push(format!("{b}°C{}", bare(&w[i + 2]).1));
            i += 3;
        } else if let Some((greek, rest)) = [("alpha-", "α-"), ("beta-", "β-")].iter().find_map(|(g, s)| l.starts_with(g).then(|| (*s, &w[i][g.len()..]))) && rest.starts_with("D-") | rest.starts_with("L-") {
            out.push(format!("{greek}{rest}"));
            i += 1;
        } else {
            out.push(w[i].clone());
            i += 1;
        }
    }
    // ΔG = ΔH - TΔS: only between quantities
    let term = |w: &str| w.contains('Δ') || w.contains("E°");
    let mut text: Vec<String> = vec![];
    let mut i = 0;
    while i < out.len() {
        let found = [(&["is", "equal", "to"][..], "="), (&["equals"], "="), (&["minus"], "-"), (&["plus"], "+")].into_iter().find(|(said, _)| {
            i > 0 && term(&out[i - 1]) && bare(&out[i - 1]).1.is_empty() && out.get(i..i + said.len()).is_some_and(|w| w == *said)
                && out.get(i + said.len()).is_some_and(|n| term(n) || said[0] != "plus" && n == "minus" && out.get(i + said.len() + 1).is_some_and(|n| term(n)))
        });
        match found {
            Some((said, s)) => {
                text.push(s.into());
                i += said.len();
                if out[i] == "minus" { text.push(format!("-{}", out[i + 1])); i += 2; }
            }
            None => { text.push(out[i].clone()); i += 1; }
        }
    }
    text.join(" ")
}

/// "to the power minus 10" as "-10", and how many words that is.
fn power(w: &[String]) -> Option<(String, usize)> {
    let at = |i: usize| w.get(i).map(|w| w.to_lowercase()).unwrap_or_default();
    let mut i = 0;
    if at(i) == "raised" { i += 1; }
    if at(i) != "to" || at(i + 1) != "the" { return None; }
    i += 2;
    let said = at(i) == "power";
    if said { i += 1; if at(i) == "of" { i += 1; } }
    let minus = ["minus", "negative"].contains(&at(i).as_str());
    if minus { i += 1; }
    let n = at(i).replace('−', "-");
    let digits = bare(&n).0.trim_start_matches('-');
    if !(said || minus) || digits.is_empty() || digits.len() > 3 || !digits.chars().all(|c| c.is_ascii_digit()) { return None; }
    Some((format!("{}{n}", if minus { "-" } else { "" }), i + 1))
}

/// Puts back each "plus" that the final text lost between two formulas, where a live guess of the same speech had it.
pub fn restore(text: &str, guesses: &[String]) -> String {
    // the letters and digits alone, where each is in the text, and what came before it
    fn letters(t: &str) -> Vec<(usize, char)> {
        t.char_indices().filter(|(_, c)| c.is_alphanumeric()).map(|(i, c)| (i, flat(&c.to_string()).chars().next().unwrap().to_ascii_lowercase())).collect()
    }
    let mut text = text.to_string();
    // most dictations have no place where one could be missing
    let w: Vec<Option<Formula>> = text.split(' ').map(formula).collect();
    let merged = |t: &str| t.char_indices().skip(1).any(|(i, _)| formula(&t[..i]).is_some() && formula(bare(&t[i..]).0).is_some());
    if !w.windows(2).any(|p| p[0].is_some() && p[1].is_some()) && !text.split(' ').any(|t| formula(bare(t).0).is_some() && merged(t))
        && !w.iter().zip(text.split(' ').skip(1)).any(|(f, n)| f.is_some() && (n.starts_with(|c: char| c.is_ascii_digit()) || formula(bare(n).0).is_some())) { return text; }
    for g in guesses.iter().rev().take(3) {
        let g = g.replace("plus", "+").replace("Plus", "+");
        if !g.contains('+') { continue; }
        let (a, b) = (letters(&text), letters(&g));
        if a.is_empty() || b.is_empty() || a.len() * b.len() > 20_000_000 { continue; }
        // the cheapest way to turn one into the other
        let wide = b.len() + 1;
        let mut d = vec![0u16; (a.len() + 1) * wide];
        for i in 0..=a.len() {
            for j in 0..=b.len() {
                d[i * wide + j] = if i == 0 || j == 0 { (i + j) as u16 } else {
                    (d[(i - 1) * wide + j - 1] + (a[i - 1].1 != b[j - 1].1) as u16).min(d[(i - 1) * wide + j] + 1).min(d[i * wide + j - 1] + 1)
                };
            }
        }
        // for each letter of the guess: the letter of the text that is the same one. What one has beyond the end of the other
        // costs nothing. In "2H2+2R2" either 2 can be the one in "2H2O2", so the letters before a plus are matched
        // as early as possible, and those after it as late
        let end = (0..=a.len()).min_by_key(|i| d[i * wide + b.len()]).unwrap();
        let matched = |early: bool| {
            let mut same = vec![None; b.len()];
            let (mut i, mut j) = (end, b.len());
            while i > 0 && j > 0 {
                let here = d[i * wide + j];
                let hit = a[i - 1].1 == b[j - 1].1;
                let across = here == d[(i - 1) * wide + j - 1] + !hit as u16;
                let (up, left) = (here == d[(i - 1) * wide + j] + 1, here == d[i * wide + j - 1] + 1);
                if across && !(early && (up || left)) {
                    if hit { same[j - 1] = Some(i - 1); }
                    (i, j) = (i - 1, j - 1);
                } else if up { i -= 1 } else { j -= 1 }
            }
            same
        };
        let (before, after) = (matched(true), matched(false));
        let mut put: Vec<usize> = vec![];
        for (at, _) in g.match_indices('+') {
            let j = b.partition_point(|x| x.0 < at);
            // the two letters before it, or the two after it, are surely the same in both
            let left = (j > 1).then(|| (before[j - 2], before[j - 1])).and_then(|p| if let (Some(x), Some(y)) = p { (y == x + 1).then_some(y + 1) } else { None });
            let right = (j + 1 < b.len()).then(|| (after[j], after[j + 1])).and_then(|p| if let (Some(x), Some(y)) = p { (y == x + 1).then_some(x) } else { None });
            let Some(k) = left.or(right).filter(|k| *k > 0 && *k < a.len()) else { continue };
            let (l, r) = (a[k - 1].0 + text[a[k - 1].0..].chars().next().unwrap().len_utf8(), a[k].0);
            let between = &text[l..r];
            let (first, last) = (text[..l].rfind(' ').map_or(0, |i| i + 1), text[r..].find(' ').map_or(text.len(), |i| r + i));
            let (x, y) = (formula(&text[first..l]), formula(bare(&text[r..last]).0));
            let known = |f: &Formula| f.charge.is_empty() && (has(KNOWN, &f.body) || has(PLAIN, &f.body));
            let fits = match between {
                " " => x.is_some() && (y.is_some() || text[r..last].chars().all(|c| c.is_ascii_digit())),
                "" => x.as_ref().is_some_and(known) && y.as_ref().is_some_and(known),
                _ => false,
            };
            if fits { put.push(l); }
        }
        put.sort();
        put.dedup();
        for l in put.into_iter().rev() {
            let gap = if text[l..].starts_with(' ') { " plus" } else { " plus " };
            text.insert_str(l, gap);
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formulas() {
        for (said, written) in [
            ("Water is H2O and carbon dioxide is Co2.", "Water is H₂O and carbon dioxide is CO₂."),
            ("KmnO4 oxidizes Fe2+ to Fe3+ in acidic medium.", "KMnO₄ oxidizes Fe²⁺ to Fe³⁺ in acidic medium."),
            ("K2Cr2O7 is orange and CrO42⁻ is yellow.", "K₂Cr₂O₇ is orange and CrO₄²⁻ is yellow."),
            ("The sulfate ion is SO4 2- and the ammonium ion is NH4+.", "The sulfate ion is SO₄²⁻ and the ammonium ion is NH₄⁺."),
            ("The dichromate ion is Cr2O7 2-.", "The dichromate ion is Cr₂O₇²⁻."),
            ("Sodium gives Na+ and chlorine gives Cl-.", "Sodium gives Na⁺ and chlorine gives Cl⁻."),
            ("CH3COOH reacts with C2H5OH, not C6H12O6.", "CH₃COOH reacts with C₂H₅OH, not C₆H₁₂O₆."),
            ("The complex is Co(NH3)6 3+.", "The complex is [Co(NH₃)₆]³⁺."),
            ("Potassium ferrocyanide is K4FeCN6.", "Potassium ferrocyanide is K₄[Fe(CN)₆]."),
            ("Ca(OH)2 and Ni(CO)4", "Ca(OH)₂ and Ni(CO)₄"),
            ("XeF4 is square planar and XeoF4 is square pyramidal.", "XeF₄ is square planar and XeOF₄ is square pyramidal."),
            ("[H+] and [OH-] in CH3-CH2-OH, or CH2=CH-CH3.", "[H⁺] and [OH⁻] in CH₃-CH₂-OH, or CH₂=CH-CH₃."),
            ("Sulfuric acid (H2SO4) is strong.", "Sulfuric acid (H₂SO₄) is strong."),
            ("The bond order of O2+ and I3- in the gas", "The bond order of O₂⁺ and I₃⁻ in the gas"),
        ] { assert_eq!(write(said), written); }
    }

    #[test]
    fn equations() {
        for (said, written) in [
            ("H2SO4 2NaOH gives Na2SO4 2H2O.", "H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O."),
            ("Zn plus CuSO4 gives ZnSO4+ Cu.", "Zn + CuSO₄ → ZnSO₄ + Cu."),
            ("N2+3H2 double arrow 2NH3.", "N₂ + 3H₂ ⇌ 2NH₃."),
            ("n2 plus 3h2 double arrow 2nh3.", "N₂ + 3H₂ ⇌ 2NH₃."),
            ("n2 3 h2 double arrow 2 nh3.", "N₂ + 3H₂ ⇌ 2NH₃."),
            ("H2SO4 2NOH gives N2SO4 2H2O.", "H₂SO₄ + 2NaOH → Na₂SO₄ + 2H₂O."),
            ("2H2 plus O2 gives 2H2O.", "2H₂ + O₂ → 2H₂O."),
            ("2H2 plus O2 2H2O.", "2H₂ + O₂ → 2H₂O."),
            ("MnO4⁻ 8H++5 electrons gives Mn2++4H2O.", "MnO₄⁻ + 8H⁺ + 5e⁻ → Mn²⁺ + 4H₂O."),
            ("Cu2++ 2 electrons gives Cu.", "Cu²⁺ + 2e⁻ → Cu."),
            ("Fe+ CuSO4 gives FeSO4 Cu.", "Fe + CuSO₄ → FeSO₄ + Cu."),
            ("NaCl(aq) plus AgNO3(aq) gives AgCl(s) plus NaNO3(aq)", "NaCl(aq) + AgNO₃(aq) → AgCl(s) + NaNO₃(aq)"),
            ("Na+ Cl- gives NaCl.", "Na⁺ + Cl⁻ → NaCl."),
            ("NaOH gives Na+ in water.", "NaOH gives Na⁺ in water."),
            ("Mix HCl and NaOH, H2SO4 CaCO3 too.", "Mix HCl and NaOH, H₂SO₄ CaCO₃ too."),
        ] { assert_eq!(write(said), written); }
    }

    #[test]
    fn quantities() {
        for (said, written) in [
            ("Delta G is equal to delta H minus T delta S.", "ΔG = ΔH - TΔS."),
            ("ΔG is equal to ΔH minus TΔS.", "ΔG = ΔH - TΔS."),
            ("Delta G naught equals minus nFE naught cell.", "ΔG° = -nFE°cell."),
            ("Ksp of GCl is 1.8 into 10 to the power minus 10.", "Ksp of AgCl is 1.8 × 10⁻¹⁰."),
            ("It is 6.022 into 10 to the power 23, roughly.", "It is 6.022 × 10²³, roughly."),
            ("The carbon is sp3 hybridized in methane and d2sp3 there.", "The carbon is sp³ hybridized in methane and d²sp³ there."),
            ("The configuration of chromium is 3d5 4s1.", "The configuration of chromium is 3d⁵ 4s¹."),
            ("1S2 2S2 2P6 3S1.", "1s² 2s² 2p⁶ 3s¹."),
            ("Heat it to 25 degrees Celsius at 1 atm.", "Heat it to 25°C at 1 atm."),
            ("Alpha-D-glucose and beta-D-glucose are anomers.", "α-D-glucose and β-D-glucose are anomers."),
        ] { assert_eq!(write(said), written); }
    }

    #[test]
    fn everything_else_stays() {
        for t in ["", " ", "  a  b ", "Upload it to S3 and press F5.", "Change the h2 to an h3 and the H2 too.", "SN1 and SN2 reactions of alkyl halides.", "It got a B+ or C-, no, an A+.", "A P2P network of PS5 consoles, W3C and USB3.",
            "I plus he gives no answer.", "The river delta is not wide, 10 to the left.", "He gives 5 electrons a push.", "No, as in at, be 2 or 3.", "Section 2B, 3D prints and 4K", "K2 is a mountain.", "E1 and E2 elimination", "The O(n) loop, Vec<u8> and i32 + u64", "C++ and C#",
            "[x] done, a[0] = b[1], file(s) and I-95, CO-OP, A-B=C", "Use Ti- TypeScript for the widget, Co- commit it.", "The 2SP3 hybridized one", "Add 2 H atoms and 3 K more", "My CS50 class at 10 to 12", "The pH is equal to pKa plus log of salt by acid.", "Sonnet 5.6 gives 2 answers plus 3 more", "é → ₂ ² Δ ⇌", "+", "++", "10 to the", "(", "H(", ")2"] {
            assert_eq!(write(t), t);
        }
    }

    #[test]
    fn lost_signs_come_back() {
        let g = |t: &str, guess: &str| write(&restore(t, &[guess.to_string()]));
        assert_eq!(g("H2SO4 2NaOH and more.", "H2SO 4+2 NaOH and"), "H₂SO₄ + 2NaOH and more.");
        assert_eq!(g("2H2O2 arrow 2H2O.", "2H2 plus O2 L 2."), "2H₂ + O₂ → 2H₂O.");
        assert_eq!(g("2H2O2 2H2O.", "2H2+2R2"), "2H₂ + O₂ → 2H₂O.");
        assert_eq!(g("Bleach has H2O2 in it plus water", "Bleach has H2O2 in it plus water"), "Bleach has H₂O₂ in it plus water");
        assert_eq!(g("KMnO4 oxidizes Fe2+ to Fe3+.", "KMnO4 oxidizes Fe2+ to Fe3+"), "KMnO₄ oxidizes Fe²⁺ to Fe³⁺.");
        for (t, guess) in [("", "+"), ("a", "+a+"), ("two plus two", "2+2"), ("ट é 2H2", "é + ट+"), ("C plus plus", "C++")] { assert_eq!(restore(t, &[guess.to_string()]), t); }
    }
}
