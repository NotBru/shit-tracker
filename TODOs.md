## Queued

## Not queued
- Ensure PQ
- Try a CV model inside the app
- Energy chart: every component needs two lines traced (from least to more energy), which are the minimum and maximum fraction they hold as computed by scaling the (prots, fats, carbs) vector to fit the energy level, and setting the least and greatest value of the nutrient while keeping the rest fixed at their mean. Don't color the middle, but rather only the lines. The rest should be black (or white, according to the theme)

## Solved
1. Notes that have hit "save" too soon don't show immediately in the log. They should show immediately in the log.
2. Camera should open default back camera
3. Android: "+ add unit", "+ measurement" and "+ add component" should put the cursor in the new row (like the web; a component also scrolls up)
4. 0 RIRs should be assumed errorless.
5. The explore menu looks like shit on the phone because the pie chart and the databases are not collapsable, so in small screens the list of shit sorted by nutrient per calories is too small to be practical.
6. Have fat be the mustardish color, and carbs be white-ish
7. Sets must be editable! and their timeline expanded when clicking on them in the database edit field.
8. + in or out should just be split into in or out, one button at the left and another at the right
9. Have positive balances be green.
10. User-set password before displaying the money tab, each time. Ask me how to handle this (encrypt vs. hold plaintext but have it far from the user)
11. Make everything hidden by default, with an eye to show all, and individual eyes per bucket.
12. Improve dashboard for guilt in money.
13. Money tracker's food selector is broken in the Android app. You select something and it gets selected but it doesn't show what you've selected in the dropdown UI
14. Claude yo, this picture didn't upload fix this shit
15. Food entries should pre-fill to the last entered values. Clicking a field from that state should blank the field.
16. Add default spending categories for food:
  - Food (outside)
  - Food (homemade)
  Check if we can actually assign one to each food entry.
17. For every category, I want a “what” value just like the food category has a bound food that represents “what” has been eaten, in order to later on track what has been eaten.
18. Ensure clicking on an spending category shows the details of what has been spent specifically
19. Claude: the money tracker doesn't have an eye specific to the spending breakdown
20. Claude: inside each spend category, sort by amount spent as well
21. Flat White but the "what" menu doesn't show me the non-concoction Flat White
22. Positive entries (paid back) count in spending; the same what merged in a category's details
23. A new category: Food (luxuroid)
24. Claude: food should have a "default spend category" but not force that to be the category you input in the spend tracker
25. Claude, having the Money screen blocked by passport (like when you swap app) shouldn't forget data e.g. when submitting a form
26. Claude, I want the exercises aggregates comparison (maxes) to be computed "sessionly" (last two sessions that have the exercise), weekly and monthly
