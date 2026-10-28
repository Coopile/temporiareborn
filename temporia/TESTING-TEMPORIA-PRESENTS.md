# Testing checklist: presents, timers, and package rendering

1. Back up `data/db.json`, `data/uploads/`, and `data/assets/`.
2. Run `node --check server.js` from `tcur/`.
3. Start the app with the same environment/configuration used by your site.
4. In Admin → Items & Accessories, upload/approve a reward item and note its item ID.
5. Upload a present item, set “Is a present?” to Yes, enter the reward item ID, and set a short timer such as 0h 1m 0s.
6. Open the present item page while signed in. Confirm the countdown ticks, click Open Present, and verify the reward appears in inventory.
7. Try opening the same present again; it should be rejected. Use a second account to verify each account can claim it once while the present remains available.
8. Wait for the timer to expire; verify the page says Expired and the server rejects purchases/opening.
9. Test package OBJ uploads with named groups `Head`, `Torso`, `LeftArm`, `RightArm`, `LeftLeg`, and `RightLeg`; inspect avatar preview and wear/remove behavior.

Notes: This implementation treats the present as globally available to eligible accounts until its optional timer expires, with one claim per account. Output item must already exist and be approved. Timer is set when the item is created/updated, not a recurring timer.
