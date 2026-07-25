//! Tokenizer + recursive-descent parser for the Excel formula subset the
//! solver engines can evaluate. Produces an AST with unresolved cell refs;
//! `program.rs` resolves refs to value slots.

use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub enum Token {
    Num(f64),
    CellRef(String), // normalized, e.g. "A1" ($ stripped)
    Ident(String),   // function name, TRUE/FALSE
    Str(String),
    Plus,
    Minus,
    Star,
    Slash,
    Caret,
    Percent,
    Amp,
    LParen,
    RParen,
    Comma,
    Colon,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Op {
    Add,
    Sub,
    Mul,
    Div,
    Pow,
    Eq,
    Ne,
    Lt,
    Le,
    Gt,
    Ge,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Ast {
    Num(f64),
    Ref(String),
    /// Rectangular range "A1:B3" — only legal as a function argument.
    Range(String, String),
    Bin(Op, Box<Ast>, Box<Ast>),
    Neg(Box<Ast>),
    Call(String, Vec<Ast>),
}

#[derive(Debug, Clone)]
pub struct ParseError(pub String);

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "formula parse error: {}", self.0)
    }
}

fn is_cell_ref(s: &str) -> bool {
    let s = s.replace('$', "");
    let letters: String = s.chars().take_while(|c| c.is_ascii_alphabetic()).collect();
    let rest = &s[letters.len()..];
    !letters.is_empty()
        && letters.len() <= 3
        && !rest.is_empty()
        && rest.chars().all(|c| c.is_ascii_digit())
}

pub fn normalize_ref(s: &str) -> String {
    s.replace('$', "").to_ascii_uppercase()
}

pub fn tokenize(input: &str) -> Result<Vec<Token>, ParseError> {
    let mut out = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            ' ' | '\t' | '\n' | '\r' => i += 1,
            '+' => {
                out.push(Token::Plus);
                i += 1;
            }
            '-' => {
                out.push(Token::Minus);
                i += 1;
            }
            '*' => {
                out.push(Token::Star);
                i += 1;
            }
            '/' => {
                out.push(Token::Slash);
                i += 1;
            }
            '^' => {
                out.push(Token::Caret);
                i += 1;
            }
            '%' => {
                out.push(Token::Percent);
                i += 1;
            }
            '&' => {
                out.push(Token::Amp);
                i += 1;
            }
            '(' => {
                out.push(Token::LParen);
                i += 1;
            }
            ')' => {
                out.push(Token::RParen);
                i += 1;
            }
            ',' => {
                out.push(Token::Comma);
                i += 1;
            }
            ':' => {
                out.push(Token::Colon);
                i += 1;
            }
            ';' => {
                // some locales use ';' as an argument separator
                out.push(Token::Comma);
                i += 1;
            }
            '=' => {
                out.push(Token::Eq);
                i += 1;
            }
            '<' => {
                if i + 1 < chars.len() && chars[i + 1] == '=' {
                    out.push(Token::Le);
                    i += 2;
                } else if i + 1 < chars.len() && chars[i + 1] == '>' {
                    out.push(Token::Ne);
                    i += 2;
                } else {
                    out.push(Token::Lt);
                    i += 1;
                }
            }
            '>' => {
                if i + 1 < chars.len() && chars[i + 1] == '=' {
                    out.push(Token::Ge);
                    i += 2;
                } else {
                    out.push(Token::Gt);
                    i += 1;
                }
            }
            '"' => {
                let mut s = String::new();
                i += 1;
                while i < chars.len() && chars[i] != '"' {
                    s.push(chars[i]);
                    i += 1;
                }
                if i >= chars.len() {
                    return Err(ParseError("unterminated string".into()));
                }
                i += 1; // closing quote
                out.push(Token::Str(s));
            }
            _ if c.is_ascii_digit() || c == '.' => {
                let start = i;
                while i < chars.len()
                    && (chars[i].is_ascii_digit()
                        || chars[i] == '.'
                        || chars[i] == 'e'
                        || chars[i] == 'E'
                        || ((chars[i] == '+' || chars[i] == '-')
                            && i > start
                            && (chars[i - 1] == 'e' || chars[i - 1] == 'E')))
                {
                    i += 1;
                }
                let text: String = chars[start..i].iter().collect();
                let n: f64 = text
                    .parse()
                    .map_err(|_| ParseError(format!("bad number '{}'", text)))?;
                out.push(Token::Num(n));
            }
            _ if c.is_ascii_alphabetic() || c == '$' || c == '_' => {
                let start = i;
                while i < chars.len()
                    && (chars[i].is_ascii_alphanumeric()
                        || chars[i] == '$'
                        || chars[i] == '_'
                        || chars[i] == '.')
                {
                    i += 1;
                }
                let text: String = chars[start..i].iter().collect();
                if is_cell_ref(&text) {
                    out.push(Token::CellRef(normalize_ref(&text)));
                } else {
                    out.push(Token::Ident(text.to_ascii_uppercase()));
                }
            }
            _ => return Err(ParseError(format!("unexpected character '{}'", c))),
        }
    }
    Ok(out)
}

pub struct Parser {
    tokens: Vec<Token>,
    pos: usize,
}

impl Parser {
    pub fn parse(formula: &str) -> Result<Ast, ParseError> {
        let f = formula.strip_prefix('=').unwrap_or(formula);
        let tokens = tokenize(f)?;
        let mut p = Parser { tokens, pos: 0 };
        let ast = p.parse_cmp()?;
        if p.pos != p.tokens.len() {
            return Err(ParseError(format!(
                "unexpected trailing tokens at position {}",
                p.pos
            )));
        }
        Ok(ast)
    }

    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<Token> {
        let t = self.tokens.get(self.pos).cloned();
        if t.is_some() {
            self.pos += 1;
        }
        t
    }

    fn parse_cmp(&mut self) -> Result<Ast, ParseError> {
        let mut lhs = self.parse_concat()?;
        while let Some(op) = match self.peek() {
            Some(Token::Eq) => Some(Op::Eq),
            Some(Token::Ne) => Some(Op::Ne),
            Some(Token::Lt) => Some(Op::Lt),
            Some(Token::Le) => Some(Op::Le),
            Some(Token::Gt) => Some(Op::Gt),
            Some(Token::Ge) => Some(Op::Ge),
            _ => None,
        } {
            self.next();
            let rhs = self.parse_concat()?;
            lhs = Ast::Bin(op, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_concat(&mut self) -> Result<Ast, ParseError> {
        // String concat is unsupported in a numeric engine; reject explicitly.
        let lhs = self.parse_add()?;
        if matches!(self.peek(), Some(Token::Amp)) {
            return Err(ParseError(
                "string concatenation (&) is not supported in solver formulas".into(),
            ));
        }
        Ok(lhs)
    }

    fn parse_add(&mut self) -> Result<Ast, ParseError> {
        let mut lhs = self.parse_mul()?;
        loop {
            let op = match self.peek() {
                Some(Token::Plus) => Op::Add,
                Some(Token::Minus) => Op::Sub,
                _ => break,
            };
            self.next();
            let rhs = self.parse_mul()?;
            lhs = Ast::Bin(op, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_mul(&mut self) -> Result<Ast, ParseError> {
        let mut lhs = self.parse_pow()?;
        loop {
            let op = match self.peek() {
                Some(Token::Star) => Op::Mul,
                Some(Token::Slash) => Op::Div,
                _ => break,
            };
            self.next();
            let rhs = self.parse_pow()?;
            lhs = Ast::Bin(op, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    // Excel: unary minus binds tighter than ^, and ^ is left-associative.
    fn parse_pow(&mut self) -> Result<Ast, ParseError> {
        let mut lhs = self.parse_unary()?;
        while matches!(self.peek(), Some(Token::Caret)) {
            self.next();
            let rhs = self.parse_unary()?;
            lhs = Ast::Bin(Op::Pow, Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }

    fn parse_unary(&mut self) -> Result<Ast, ParseError> {
        match self.peek() {
            Some(Token::Minus) => {
                self.next();
                Ok(Ast::Neg(Box::new(self.parse_unary()?)))
            }
            Some(Token::Plus) => {
                self.next();
                self.parse_unary()
            }
            _ => self.parse_postfix(),
        }
    }

    fn parse_postfix(&mut self) -> Result<Ast, ParseError> {
        let mut e = self.parse_primary()?;
        while matches!(self.peek(), Some(Token::Percent)) {
            self.next();
            e = Ast::Bin(Op::Div, Box::new(e), Box::new(Ast::Num(100.0)));
        }
        Ok(e)
    }

    fn parse_primary(&mut self) -> Result<Ast, ParseError> {
        match self.next() {
            Some(Token::Num(n)) => Ok(Ast::Num(n)),
            Some(Token::Str(_)) => Err(ParseError(
                "text values are not supported in solver formulas".into(),
            )),
            Some(Token::CellRef(a)) => {
                if matches!(self.peek(), Some(Token::Colon)) {
                    self.next();
                    match self.next() {
                        Some(Token::CellRef(b)) => Ok(Ast::Range(a, b)),
                        _ => Err(ParseError("expected cell ref after ':'".into())),
                    }
                } else {
                    Ok(Ast::Ref(a))
                }
            }
            Some(Token::Ident(name)) => {
                match name.as_str() {
                    "TRUE" => return Ok(Ast::Num(1.0)),
                    "FALSE" => return Ok(Ast::Num(0.0)),
                    _ => {}
                }
                if matches!(self.peek(), Some(Token::LParen)) {
                    self.next();
                    let mut args = Vec::new();
                    if matches!(self.peek(), Some(Token::RParen)) {
                        self.next();
                    } else {
                        loop {
                            args.push(self.parse_cmp()?);
                            match self.next() {
                                Some(Token::Comma) => continue,
                                Some(Token::RParen) => break,
                                _ => return Err(ParseError("expected ',' or ')'".into())),
                            }
                        }
                    }
                    Ok(Ast::Call(name, args))
                } else {
                    Err(ParseError(format!(
                        "unknown identifier '{}' (named ranges are not supported)",
                        name
                    )))
                }
            }
            Some(Token::LParen) => {
                let e = self.parse_cmp()?;
                match self.next() {
                    Some(Token::RParen) => Ok(e),
                    _ => Err(ParseError("expected ')'".into())),
                }
            }
            other => Err(ParseError(format!("unexpected token {:?}", other))),
        }
    }
}

/// Expand a rectangular range "A1"–"B3" into individual refs, column-major
/// order not required — row-major matches Excel reading order.
pub fn expand_range(a: &str, b: &str) -> Result<Vec<String>, ParseError> {
    let (c1, r1) = split_ref(a)?;
    let (c2, r2) = split_ref(b)?;
    let (c_lo, c_hi) = (c1.min(c2), c1.max(c2));
    let (r_lo, r_hi) = (r1.min(r2), r1.max(r2));
    if (c_hi - c_lo + 1) * (r_hi - r_lo + 1) > 100_000 {
        return Err(ParseError(format!("range {}:{} is too large", a, b)));
    }
    let mut out = Vec::new();
    for r in r_lo..=r_hi {
        for c in c_lo..=c_hi {
            out.push(format!("{}{}", col_name(c), r));
        }
    }
    Ok(out)
}

/// "BC12" -> (column index 1-based, row 1-based)
pub fn split_ref(s: &str) -> Result<(u32, u32), ParseError> {
    let letters: String = s.chars().take_while(|c| c.is_ascii_alphabetic()).collect();
    let digits = &s[letters.len()..];
    if letters.is_empty() || digits.is_empty() {
        return Err(ParseError(format!("bad cell ref '{}'", s)));
    }
    let mut col: u32 = 0;
    for ch in letters.chars() {
        col = col * 26 + (ch.to_ascii_uppercase() as u32 - 'A' as u32 + 1);
    }
    let row: u32 = digits
        .parse()
        .map_err(|_| ParseError(format!("bad cell ref '{}'", s)))?;
    Ok((col, row))
}

pub fn col_name(mut col: u32) -> String {
    let mut s = String::new();
    while col > 0 {
        let rem = (col - 1) % 26;
        s.insert(0, (b'A' + rem as u8) as char);
        col = (col - 1) / 26;
    }
    s
}
