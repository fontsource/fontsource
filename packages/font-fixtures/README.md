# @fontsource-utils/font-fixtures

Private test inputs, not a runtime dependency. Node suites use `loadFontFixture(filename)` or the named loaders to get fresh bytes. Worker tests import assets from `@fontsource-utils/font-fixtures/fonts/<filename>?inline` through Vite instead of loading Node filesystem code.
