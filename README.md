# Questglot

**This application is developed by AI agents.**

Questglot will capture a game window, translate the text in it with Claude, and show the translation beside the game or
drawn over the picture. It is meant for playing games in languages you don't read, on Windows and Linux.

**Status: planning.** There is nothing to install yet.

- [Design](docs/design.md): what it will do and why
- [Build plan](docs/build-plan.md): the order of work
- [Feasibility notes](docs/feasibility.md): what has been tested so far

## What it will do

- Capture the chosen game window with a button, a keyboard shortcut or a local URL, such as from a Stream Deck.
- Show the original text and its translation below the picture, or draw the translation over the picture.
- Remember names and story for each game, while sending Claude only a short summary.
- Use a Claude account you choose for it, and show how much of its limits you have used.

## What it needs

It will need [Claude Code](https://claude.com/claude-code) installed and signed in to your own Claude account.
Questglot is not made or endorsed by Anthropic.

Licensed under the [MIT licence](LICENSE).
