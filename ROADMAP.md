# Roadmap — moved to GitHub issues

velcoretech.com's managed-IT/cybersecurity content moved to **GetSec** (getsec.io) in the December 2026 brand
split. Every open item from the old roadmap concerned that MSP site, so it now lives as an issue in
VelcoreTech/getsec.io, label `roadmap`:
**https://github.com/VelcoreTech/getsec.io/issues?q=is%3Aissue+label%3Aroadmap**

Backlog for velcoretech.com itself goes in this repo's issues:
https://github.com/VelcoreTech/velcoretech.com/issues

Why it moved (2026-12-02): this file said "replace the placeholder details before deploy", nobody read it at
deploy time, and placeholder case studies shipped. The build now fails on placeholder markers in served files
(`scripts/served-content-guard.mjs`). The full previous text is in git history (`git log -- ROADMAP.md`).
