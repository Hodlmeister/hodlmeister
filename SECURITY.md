# Security

## Reporting a problem

Please don't open a public issue. Report it privately through GitHub instead:
**[Security → Report a vulnerability](https://github.com/Hodlmeister/hodlmeister/security/advisories/new)**.
Say what you found and how to reproduce it. You'll get an answer there.

Things worth reporting: anything that sends ledger contents off the machine, code that could run from a
crafted ledger or `coins.json`, problems in the Docker image or its nginx setup, and anything that could make
someone pay to a donation address other than the ones in [DONATE.md](DONATE.md) in this repository.

## What is by design

The app has no login: whoever can open it can read the ledger. That is documented, and the answer is to keep it
on your home network or behind a VPN or a proxy with a login
([Docker & NAS](https://hodlmeister.github.io/hodlmeister/deploy)). Reports that it has no login are not
vulnerabilities, but ideas for making that clearer are welcome as issues.

## Supported versions

Only the latest release (`latest`) and the main branch (`edge`) get fixes.
