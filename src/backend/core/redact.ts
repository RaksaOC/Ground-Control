/* Takes secrets out of text before Ask sends it anywhere. When in doubt it hides too much, not too little. */
const HIDE = "[hidden]";
const redact = (s: string) =>
  String(s)
    .replace(/-----BEGIN [^-]+-----[\s\S]*?(-----END [^-]+-----|$)/g, HIDE)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@"'`]*@/gi, `$1${HIDE}@`)
    .replace(/\beyJ[\w-]{8,}\.[\w-]+(\.[\w-]*)?/g, HIDE)
    .replace(/\b(Bearer|Basic|Token)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDE}`)
    .replace(/\b(sk|pk|rk|gh[pousr]|github_pat|glpat|xox[abprs]|AKIA|ASIA|AIza|whsec|npm|hf|gsk|dckr_pat)[-_]?[A-Za-z0-9_-]{12,}/g, HIDE)
    .replace(
      /(["']?\b[\w.-]*(?:pass(?:word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential|auth|cookie|session|signature|dsn|otp|salt)[\w.-]*["']?\s*[:=]\s*)("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s,;&}\]]+)/gi,
      `$1${HIDE}`,
    )
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Z])(?=[A-Za-z0-9+/_-]*[a-z])[A-Za-z0-9+/_-]{32,}={0,2}/g, HIDE);
export { redact, HIDE };
