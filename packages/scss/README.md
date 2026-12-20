# Fontsource SCSS

Generate custom `@font-face` rules from Fontsource packages. For standard stylesheets, import the font package directly from your application.

## Installation

```sh
npm install @fontsource-utils/scss @fontsource/open-sans
```

Enable the [Node package importer](https://sass-lang.com/documentation/at-rules/use/#pkg-ur-ls) in Dart Sass 1.72.0 or later.

```scss
@use "pkg:@fontsource-utils/scss" as fs;
@use "pkg:@fontsource/open-sans/scss" as font;

@include fs.faces(font.$metadata, $weights: (400, 700), $display: optional);
```

To add descriptors to each generated `@font-face` rule, pass a block to `faces`:

```scss
@include fs.faces(font.$metadata, $weights: (400, 700)) {
  size-adjust: 105%;
  ascent-override: 90%;
}
```

Use `generator` with a content block to write entire rules yourself. Both mixins support v5 and v6 font packages. For variable fonts, choose a bundle with `$axes` rather than requesting individual weights. Leave `$formats` unset to use the package defaults. V6 packages provide only WOFF2.

Upgrading from 0.3.0? Replace `fs.entrypoint(font.$metadata)` with `fs.faces(font.$metadata)`. For `700.css`, pass `$weights: 700`.

Check that your bundler emits the referenced fonts. If you copy them yourself, set `$directory` to the public URL of their folder.

Learn more in the [Fontsource SCSS documentation](https://fontsource.org/docs/getting-started/sass-introduction).

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
