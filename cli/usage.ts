export const USAGE = `drypoint turns a picture into character art.

  drypoint photo.jpg                open it and tune it
  drypoint photo.jpg > art.txt      convert without the interface
  drypoint photo.jpg -w 100 -o art.txt
  curl -s example.com/photo.jpg | drypoint -

Options
  -w, --width <cells>     width of the art, 8 to 400 (64)
      --mode <mode>       ascii, blocks or braille (ascii)
      --tone <amount>     -50 darker to 50 brighter, as --tone=-20 (0)
      --detail <amount>   0 brightness only to 100 shape only (80)
      --glyphs <set>      standard or full (standard)
      --color             keep the picture's colors
      --invert            for a light background
  -o, --output <file>     write the art to a file, or - for the terminal
  -f, --force             replace the output file if it exists
      --print             write the art to the terminal and exit
  -h, --help
      --version`
