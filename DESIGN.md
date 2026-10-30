# Manto Eat Design System

## Brand direction

Manto Eat combines modern minimalism with a restrained retro-digital accent. The current home page is the visual source of truth. Product pages should feel quieter and more structured without losing the warm orange-red brand cue.

## Foundations

- Canvas: `#eef2f3`
- Surface: `#ffffff`
- Soft surface: `#f5f5f4`
- Ink: `#242729`
- Muted ink: `#667077`
- Border: `#dce2e4`
- Primary: `#d76543`
- Primary hover: `#bf5738`
- Focus: primary at 18% opacity, with a visible 3px ring
- Radius: 6px tags, 10px controls, 16px cards, full pill for primary home controls
- Elevation: borders first; use only a light two-layer shadow for interactive or floating surfaces
- Spacing scale: 4, 8, 12, 16, 24, 32, 48px

## Typography

- Home display: Unifont, regular only
- Product display: Chiron GoRound TC Variable, with Noto Sans SC fallback for unsupported simplified glyphs
- Recipe and food names: Noto Sans SC Variable
- Navigation, body, controls, and tables: Noto Sans SC Variable
- Numeric data: Noto Sans SC Variable with tabular numerals
- Page title: responsive 28–36px, 1.2 line height
- Section title: 18–22px, 1.3 line height
- Body: 14–16px, 1.6 line height
- Caption: 12px, 1.45 line height

## Components

- Cards use a white surface, warm-neutral content rhythm, 16px radius, and a hairline border.
- Interactive cards may lift 2px and gain a soft shadow on hover.
- Dense cards reduce padding but keep labels and controls aligned.
- Primary actions use orange-red; secondary actions are outlined or ghost.
- Inputs share a 40px minimum height, 10px radius, clear focus ring, and readable disabled state.
- Status labels use Badge variants rather than one-off colored spans.

## Do / don't

- Do preserve the home page layout and its existing responsive behavior.
- Do keep calculation, safety, and budget warnings visible.
- Do use semantic tokens and existing shadcn primitives.
- Don't add decorative stock imagery, gradients, or animation libraries.
- Don't add product copy merely to fill space.
- Don't use Chiron GoRound TC for recipe names because it lacks reliable Simplified Chinese coverage.
