# Security

## Report a problem

Please do not open a public issue for a security problem. On GitHub, open the **Security** tab and choose **Report a vulnerability**, so only the maintainer can read it. If that button is missing, open an issue that says only that you have found a security problem, without details.

Say which version you used, what a visitor or a host could be exposed to, and how to repeat it. A small example file helps.

## What the program does and does not do

- It runs in the browser. Models and scenes are read on your computer and are not uploaded.
- It loads only files from its own address. Models may only use textures that you dropped in with them.
- Scenes, material files and models from other people are checked when they are opened. They can still be large and slow, so open files from people you trust.
- The start files run a small web server that answers only your own computer.
- Only the newest version gets fixes.
