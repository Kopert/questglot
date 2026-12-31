# "On top" is remembered, also when KDE does not answer at one start, and can be tried again.
run first new on-top~on state~onTop~true
run failed new-without-kwin state~onTop~false state~onTopFailed~true picture~notice kwin~back click-button~"Try again" state~onTop~true state~onTopFailed~false picture~after
run restart new state~onTop~true
