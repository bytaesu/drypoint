# drypoint

Pictures as character art, in the terminal.

```sh
# Install the package
npm install -g drypoint

# Open it
drypoint
```

Every setting has a letter. Press it to change it, with shift to go back. `?` lists the rest.

Piped, or given `-o`, it prints the art and exits.

```sh
drypoint photo.jpg -w 100 > art.txt
curl -s example.com/photo.jpg | drypoint -
```

A cell becomes the character whose ink sits where its light does. Glyph shapes are measured from
real terminal fonts, not assumed. `blocks` uses half blocks in color; `braille` uses dots.

PNG and JPEG. Node 26.

From source, `bun install && bun run build` makes a native binary at `dist/drypoint`.

## Notes

`drypoint *` reads a file named like an option as an option. Write `drypoint -- *` where the names
are not yours.

`drypoint <(command)` is refused: a pipe under a picture's name could be read without end. Use
`command | drypoint -`.

Blocks mode needs a terminal that draws ambiguous-width characters narrow, as most do.
