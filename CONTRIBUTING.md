# Contributing to RaspSMS Frontend

Contributions, bug reports, and security improvements are welcome.

## Reporting Bugs & Enhancements

- Open an issue at <https://github.com/antonatosn/rasp-sms-frontend/issues> with reproduction steps, browser version, and screenshots/console errors (redact credentials and personal phone numbers).
- For **security vulnerabilities**, do **not** open a public issue — follow [SECURITY.md](SECURITY.md) and use GitHub Private Vulnerability Reporting.

## Pull Request Process

1. Fork the repository and create a branch from `main`.
2. Add or update automated Vitest unit tests (`src/app/*.spec.ts`) and `fast-check` property-based tests for new features and bug fixes.
3. Verify all checks pass cleanly before opening a pull request:

```bash
npm ci
npx tsc --noEmit
npm audit --omit=dev --audit-level=high
npx vitest run --coverage
npm run build
shellcheck -S error deploy/deploy-web.sh
```

## Coding & Quality Standards

- Angular v22 standalone components with strict TypeScript (`strict: true`), zoneless signals, and strict CSP compatibility (no unsafe inline scripts or `innerHTML` on untrusted data).
- Maintain >80% Vitest test coverage and zero `tsc` or `npm audit --omit=dev` high/critical findings.
- All contributions are licensed under the repository's [MIT License](LICENSE).
