---
name: Canvas
description: A quiet whiteboard workspace with expressive, handwritten boards.
colors:
  primary: "#16181d"
  primary-hover: "#30343d"
  focus: "#ff4a26"
  ink: "#16181d"
  accent: "#ff4a26"
  muted: "#565b66"
  paper: "#ffffff"
  workspace: "#f5f6f8"
  control-line: "#e3e5ea"
  canvas-dots: "#cfd3dc"
  preview: "#f5f6f8"
  board-ink: "#303c36"
  sticky: "#fff0b8"
  discover: "#e2ecff"
  discover-ink: "#3e67a7"
  try: "#fff0c9"
  try-ink: "#9b6615"
  create: "#e7e0fa"
  create-ink: "#76539c"
  return: "#ddefdf"
  return-ink: "#39764f"
  error: "#a3261f"
typography:
  display:
    fontFamily: "Caveat, cursive"
    fontSize: "47px"
    fontWeight: 700
  headline:
    fontFamily: '"DM Sans", sans-serif'
    fontSize: "29px"
    fontWeight: 700
    letterSpacing: "-0.04em"
  body:
    fontFamily: '"DM Sans", sans-serif'
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: '"DM Sans", sans-serif'
    fontSize: "14px"
    fontWeight: 600
  note:
    fontFamily: "Caveat, cursive"
    fontSize: "22px"
    fontWeight: 500
rounded:
  field: "6px"
  control: "8px"
  card: "12px"
  floating: "12px"
  form: "14px"
  button: "10px"
spacing:
  label-gap: "6px"
  control-gap: "7px"
  card-gap: "28px 20px"
  panel-inset: "24px"
  dot-grid: "20px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.button}"
    padding: "9px 16px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
  field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "9px"
  header:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    height: "60px"
    padding: "0 26px"
  mode-chip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    padding: "4px 7px"
  board-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  tool-rail:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.floating}"
    padding: "5px"
  sticky-note:
    backgroundColor: "{colors.sticky}"
    textColor: "{colors.ink}"
    typography: "{typography.note}"
    width: "164px"
    height: "112px"
---

# Design System for Canvas

## Overview

**Creative North Star: "The shared sketchbook"**

White surfaces and near-black controls frame a large, dotted drawing area. One marker orange is used the way a pen is: for marks, selection, and focus. Handwritten diagrams carry the color and personality. The board library uses SVG previews of saved content so teammates can recognize their work at a glance.

**Key Characteristics:**

- White controls with near-black primary actions and active tool.
- A logo drawn in one pen stroke: it writes a C and keeps going. It also works as the favicon.
- A home page whose hero is a real, playable board built from the editor's own code.
- Handwritten SVG artwork with named pastel stages, arrows, and notes.
- A focused opening view on phones, with pan and Fit available throughout.

## Colors

Near-black identifies forward actions and the active tool. Marker orange (`--accent`) draws the logo, underlines, selection boxes, and focus rings. It has 3.3:1 contrast on white, so never use it for small text. Light dots and fine neutral borders mark the canvas and controls. Shared values are CSS variables in `apps/web/src/shared/style.css`. Dark ink anchors interface text and handwritten content. Blue, amber, lavender, and green pair light tints with stronger ink to group the four sample stages. The stage names and arrows also convey sequence. Warm yellow marks editable sticky notes.

## Typography

DM Sans gives navigation, forms, statuses, and board metadata a consistent reading rhythm. Caveat belongs to the board artifact. Its sample title is 47 SVG units at weight 700 and the editable note text is 22px before canvas scaling. The library heading scales from 28px to 40px. Guide headings use 26px DM Sans and the topic titles use 23px. Control labels use weight 600.

## Layout

The editor fills the viewport with a 60px header and a flexible SVG surface. The tool rail sits at the upper left, zoom controls at the lower right, and the dot pattern repeats every 20px. The board library has a 1180px maximum width, 28px row gaps and 20px column gaps. Four columns become two at 1000px and one at 560px. Standard desktop previews are 168px high. The latest board on the first page spans two columns and two rows on wide screens. Authentication forms cap at 390px.

At 650px and below, the header is 54px high, the editor keeps the brand mark, and the sample's View only indicator sits below the header. The sample opens on its title and first stage at a readable scale. Drag or pinch to explore and use Fit to see the whole board. Private boards open in view-only mode at this width.

## Elevation & Depth

Cards and forms use borders to define edges. A low shadow lifts floating editor controls and note forms above the canvas. Sticky notes use a slight offset silhouette and sample notes alternate a subtle rotation to suggest paper on the board.

## Shapes

Use 6px field corners, 8px utility controls, 12px board previews, and 12px floating controls. Primary actions use a 10px radius, or 12px on the home page. The sample stage cards have rounded corners and a colored header. Sticky notes keep straight paper edges.

## Components

- **Buttons.** Use a near-black button for the route's primary action. Use outlined white buttons for utility actions. Keyboard focus uses a 3px orange outline with a 2px offset.
- **Navigation and status.** Pair the Canvas pen mark with the wordmark or back action as appropriate. Attach the eye icon to the sample's View only label.
- **Fields.** Place visible labels above bordered email, password, and note fields. Keep note editing in a centered canvas form and show save feedback in the editor.
- **Board cards.** Show bounded artwork previews, the background and available images above the title and relative edit time. Label shared boards and offer deletion only to owners.
- **Board guide.** Expand the selected panel above the starters. Pair a topic list with animated board artwork and instructions. At 700px and below the topic list becomes a select control, and the sample preview offers zoom and fit. Respect reduced motion by showing static artwork without Replay.
- **Canvas tools.** Group drawing tools in a slim white rail. Fill the active tool in near-black and expose its pressed state. The lower properties strip shows colors, stroke style, or typography for the active tool or selection. Keep background patterns and undo/redo in the header. The zoom cluster shows the current percentage and fits the board.
- **Selection.** Use an orange outline and white resize and rotate handles. Scale the handles inversely with zoom so they remain easy to grab.

## Do's and Don'ts

- Do keep the artwork legible in the initial phone viewport.
- Do reuse the board's artwork in its dashboard preview.
- Don't apply handwriting to app controls or navigation.
- Don't rely on stage color alone to convey the order of the diagram.
