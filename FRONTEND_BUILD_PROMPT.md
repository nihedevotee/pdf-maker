# Frontend Build Prompt

Build a modern, responsive frontend landing page for a document utility web app (PDF to Document, PDF to Image, Image to PDF, and Cover Page Generator) using a mixed **Obsidian Black**, **Silver Chrome**, and **Laser Crimson Red** design system.

## Background & Video Integration

- Use an obsidian black base (`#07080A`–`#0D0F13`) and play a looping/intro hero video (`/assets/hero-carousel.mp4`) in the background with `muted`, `playsinline`, `autoplay`, and a subtle radial/vignette dark overlay so foreground UI stays crisp and readable.
- Include a "Replay Intro" or pause toggle, and respect `prefers-reduced-motion` by falling back to a static obsidian poster frame.

## Color & Surface System

- **Obsidian Black:** Page canvas, cards, and layered glass/matte panels.
- **Silver Chrome:** 1px metallic hairline borders, subtle specular gradients (`linear-gradient` silver/zinc highlights), secondary badges, icons, and metadata text.
- **Laser Crimson Red:** Primary CTA buttons, active tool tabs, focus rings, and subtle hover glow (keep contrast accessible for button labels).

## Core Sections & Features

- Top navbar with brand mark, tool anchors, and a clean GitHub/repo link.
- Hero section aligned over the video backdrop with concise headline, value prop, primary laser-crimson CTA, and secondary silver-chrome action.
- Interactive tool switcher / workspace cards for: **PDF → Doc**, **PDF → Image**, **Image → PDF**, and **Cover Page Builder** (drag-and-drop dropzone, file queue preview, format options, client-side/API-ready hooks).
- Clean footer with privacy/local-processing note.

## Code Quality

- Semantic HTML, accessible contrast, keyboard focus states, and clean component structure ready to drop into an existing GitHub repo.
