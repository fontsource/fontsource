# Fontsource SCSS

Generate custom `@font-face` rules from Fontsource packages. For standard stylesheets, import the font package directly from your application.

## Choose faces

```sh
npm install @fontsource-utils/scss @fontsource/open-sans
```

Enable the [Node package importer](https://sass-lang.com/documentation/at-rules/use/#pkg-ur-ls) in Dart Sass 1.72.0 or later.

```scss
@use "pkg:@fontsource-utils/scss" as fs;
@use "pkg:@fontsource/open-sans/scss" as font;

@include fs.faces(font.$metadata, $weights: (400, 700), $display: optional);
```

For variable fonts, use `$axes` instead of `$weights`. For example, `$axes: all` selects the full bundle.

## Add descriptors

Pass a block to `faces` to add declarations to every selected rule:

```scss
@include fs.faces(font.$metadata, $weights: (400, 700)) {
  size-adjust: 105%;
  ascent-override: 90%;
}
```

To write the whole rule yourself, use [`generator`](https://fontsource.org/docs/getting-started/generator-mixin). Its block receives a map for each face.

Check that your bundler emits the referenced fonts. If you copy them yourself, set `$directory` to the public URL of their folder.

## Upgrading from 0.3.0

Both mixins work with v5 and v6 font packages. Leave `$formats` unset so each package uses its own defaults. V6 packages provide only WOFF2.

Replace `fs.entrypoint(font.$metadata)` with `fs.faces(font.$metadata)`. For `700.css`, pass `$weights: 700`.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
