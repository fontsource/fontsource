Center a timer on the page and watch it tick from 11:11 to 11:12. If the “2” is wider than the “1”, the colon shifts a little to the left.

## Give every digit the same width

Fonts like [Inter](/fonts/inter) include a set of equal-width digits called tabular figures. Set `font-variant-numeric: tabular-nums` on the timer to use them. The colon stays put, and the numbers in your paragraphs keep their usual spacing.

## Try it in a table

Right-align a column of prices and use the same number of decimal places in every row. Turn tabular numbers on and compare $11.11 with $88.88. The decimal points should line up.

## Check your currency symbols

Look up the symbols you need in [Inter’s glyphs](/fonts/inter/glyphs). If you’re loading only part of the font, make sure your [font subsets](/docs/getting-started/subsets) include those symbols too.
