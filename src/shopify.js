import fs from 'fs';

/**
 * Searches for a product and opens it.
 * @param {import('puppeteer').Page} page
 * @param {string} productName
 */
export async function searchAndOpen(page, productName) {
    console.log(`🔍 Searching: ${productName}`);

    // Open search (CTRL + K) - Removed as it causes issues.
    // Instead we will try to find the search button and click it, 
    // or if the search input is already there, type in it.

    // Sometimes search bar is behind a button
    // Selector from junk code: button._SearchActivator_1jnfs_4
    // We try to click the search button to open the modal.
    const searchButtonSelector = 'button[class*="SearchActivator"]';
    try {
        await page.waitForSelector(searchButtonSelector, { timeout: 5000 });
        await page.click(searchButtonSelector);
    } catch (e) {
        console.log("⚠️ Could not find Search button, trying Ctrl+K fallback...");
        await page.keyboard.down('Control');
        await page.keyboard.press('K');
        await page.keyboard.up('Control');
    }

    // Wait for modal calculation/animation
    await new Promise(r => setTimeout(r, 1500));

    // The user states the search bar OPENS but nothing is typed.
    // This implies the input might not be 'input[type="search"]' or it's inside Shadow DOM.
    // However, Shopify search modals usually auto-focus the input.
    // We will try to type blindly first, which is often robust for focused modals.

    // Clear existing text just in case (Ctrl+A -> Backspace)
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');

    // Type the product name
    console.log(`⌨️ Typing "${productName}"...`);
    await page.keyboard.type(productName, { delay: 100 });

    // Wait for results to populate (network request)
    await new Promise(r => setTimeout(r, 2000));

    // Wait for results
    // Based on junk code: li[role="menuitem"] a
    try {
        await page.waitForSelector('li[role="menuitem"] a', { timeout: 10000 });
    } catch (e) {
        console.log(`❌ No specific result found for ${productName} (timeout)`);
        // Close search to reset state
        await page.keyboard.press('Escape');
        return false;
    }

    // Click first result
    const firstResult = await page.$('li[role="menuitem"] a');
    if (!firstResult) {
        console.log(`❌ No result found for ${productName}`);
        await page.keyboard.press('Escape');
        return false;
    }

    // Navigation often triggers a page load or SPA transition
    await Promise.all([
        firstResult.click(),
        page.waitForFunction(() => /\/products\/\d+/.test(location.pathname), { timeout: 20000 }).catch(() => { })
    ]);
    await page.waitForSelector('input[name="title"]', { timeout: 20000 });
    await page.waitForSelector('textarea[name="descriptionHtml"]', { timeout: 20000 });

    // Wait for product page title input to ensure we are on the page
    try {
        await page.waitForSelector('input[name="title"]', { timeout: 15000 });
        console.log(`📄 Opened product page: ${productName}`);
        return true;
    } catch (e) {
        console.error(`❌ Failed to load product page for ${productName}`);
        return false;
    }
}

/**
 * Extracts title and takes a screenshot of the main image.
 * @param {import('puppeteer').Page} page
 */
export async function extractData(page) {
    // 1. Get Title
    const title = await page.$eval('input[name="title"]', el => el.value);

    // 2. Screenshot the main image
    // User requested specific coordinates based on provided image: 
    // Top-Left: (361, 448) | Bottom-Right: (976, 652)
    // Width: 615, Height: 204

    console.log("📸 Taking screenshot at custom coordinates...");
    const screenshotBuffer = await page.screenshot({
        encoding: 'base64',
        clip: {
            x: 361,
            y: 448,
            width: 615,
            height: 204
        }
    });

    const base64Image = `data:image/png;base64,${screenshotBuffer}`;

    return { title, base64Image };
}

/**
 * Updates the product with generated metadata.
 * @param {import('puppeteer').Page} page
 * @param {object} metadata
 */
export async function updateProduct(page, metadata) {
    await new Promise(r => setTimeout(r, 2000));
    console.log("📝 Updating product fields...");
    console.log(metadata);


    // 1. Description: Human-Like Input
    // const descriptionSuccess = await updateDescriptionShopifyRTE(page, metadata.description);

    //     const html = `
    // <p>Elevate your style with the Kate Spade Hollis Heart KSW1548 Watch in radiant gold...</p>
    // <ul>
    //   <li><strong>Brand:</strong> Kate Spade</li>
    //   <li><strong>Colour:</strong> Gold</li>
    //   <li><strong>Style:</strong> Watch</li>
    //   <li><strong>Condition:</strong> Pre-loved</li>
    // </ul>
    // `.trim();

    const descriptionSuccess = await updateDescriptionShopifyRTE(page, metadata.description);
    if (!descriptionSuccess) {
        console.log("⚠️ Description update failed human-input check.");
    }
    await clickMainSaveAndWait(page, { postClickWaitMs: 4000 });

    // SEO Section: Click "Edit" to reveal fields
    try {
        console.log("🖱️ Looking for SEO 'Edit' button...");
        // We look for all buttons with aria-label="Edit" and click the last one, 
        // as the SEO section is typically at the bottom of the page.
        const editButtons = await page.$$('button[aria-label="Edit"]');
        if (editButtons.length > 0) {
            const seoEditButton = editButtons[editButtons.length - 1]; // Heuristic: SEO is usually last
            await seoEditButton.click();
            await new Promise(r => setTimeout(r, 2000)); // Wait for fields to reveal
            console.log("✅ Clicked 'Edit' button");
        } else {
            console.log("⚠️ No 'Edit' button found (SEO fields might be visible or accessible via other means)");
        }
    } catch (e) {
        console.error("⚠️ Error clicking SEO Edit button:", e);
    }

    // 2. SEO Title
    // await page.evaluate((val) => {
    //     const el = document.querySelector('input[name="seoTitle"]');
    //     if (el) {
    //         el.value = val;
    //         el.dispatchEvent(new Event('input', { bubbles: true }));
    //         el.dispatchEvent(new Event('change', { bubbles: true }));
    //     }
    // }, metadata.page_title);
    // console.log("✅ SEO Title updated");

    // // 3. Meta Description
    // await page.evaluate((val) => {
    //     const el = document.querySelector('textarea[name="seoDescription"]');
    //     if (el) {
    //         el.value = val;
    //         el.dispatchEvent(new Event('input', { bubbles: true }));
    //         el.dispatchEvent(new Event('change', { bubbles: true }));
    //     }
    // }, metadata.meta_description);
    // console.log("✅ Meta Description updated");

    // // 4. URL Handle
    // await page.evaluate((val) => {
    //     const el = document.querySelector('input[name="handle"]');
    //     if (el) {
    //         el.value = val;
    //         el.dispatchEvent(new Event('input', { bubbles: true }));
    //         el.dispatchEvent(new Event('change', { bubbles: true }));
    //     }
    // }, metadata.url_handle);
    // console.log("✅ URL Handle updated");
    await setReactField(page, 'input[name="seoTitle"]', metadata.page_title);
    console.log("✅ SEO Title updated");

    await setReactField(page, 'textarea[name="seoDescription"]', metadata.meta_description);
    console.log("✅ Meta Description updated");

    await setReactField(page, 'input[name="handle"]', metadata.url_handle);
    console.log("✅ URL Handle updated");


    await clickMainSaveAndWait(page, { postClickWaitMs: 3000 });


    // 5. Image Alt Text
    // Try to open the media modal.
    // Based on junk code, we might need to click the media item card.

    // We try to find any media preview item.
    // 5. Image Alt Text & Image Name
    // User provided specific structure for the media button.
    // It's a button with class "_Container_..." wrapping a checkbox and thumbnail.
    // We'll target the simplified class structure or attributes.
    // Selector based on user input: button._Container_150wr_1
    const mediaButtonSelector = 'button[class*="_Container_"]';

    try {
        await page.waitForSelector(mediaButtonSelector, { timeout: 5000 });
        // Click the first media item (assuming it's the main image we want to edit)
        await page.click(mediaButtonSelector);

        // Wait for modal to open
        await new Promise(r => setTimeout(r, 20000));

        // 5a. Image Name (fileBaseName)
        // User provided selector: input[name="fileBaseName"]
        const fileNameInputSelector = 'input[name="fileBaseName"]';
        try {
            await page.waitForSelector(fileNameInputSelector, { visible: true, timeout: 3000 });

            // Clear and Type Image Name
            await page.focus(fileNameInputSelector);
            await page.keyboard.down('Control');
            await page.keyboard.press('A');
            await page.keyboard.up('Control');
            await page.keyboard.press('Backspace');
            await page.type(fileNameInputSelector, metadata.image_name);
            console.log("✅ Image Name updated");
        } catch (e) {
            console.log("⚠️ Image Name input not found");
        }

        // 5b. Alt Text
        // User provided selector: textarea[name="altText"]
        const altTextInputSelector = 'textarea[name="altText"]';
        try {
            await page.waitForSelector(altTextInputSelector, { visible: true, timeout: 3000 });

            // Clear and Type Alt Text
            await page.focus(altTextInputSelector);
            await page.keyboard.down('Control');
            await page.keyboard.press('A');
            await page.keyboard.up('Control');
            await page.keyboard.press('Backspace');
            await page.type(altTextInputSelector, metadata.image_alt_text);
            console.log("✅ Alt Text updated");

            // Wait for 3 seconds to ensure the Save button becomes active
            await new Promise(r => setTimeout(r, 6000));

        } catch (e) {
            console.log("⚠️ Alt Text input not found");
        }

        // Save Media Changes
        // User requested to click the primary "Save" button in the modal.
        // Selector: button.Polaris-Button--variantPrimary
        // Save Media Changes
        try {
            console.log("🖱️ Attempting to click Media 'Save' button (VariantPrimary + aria-disabled='false')...");

            // Use page.evaluate to find and click the button directly in the DOM
            const clicked = await page.evaluate(() => {
                const buttons = Array.from(document.querySelectorAll('button.Polaris-Button--variantPrimary[aria-disabled="false"]'));
                const saveBtn = buttons.find(b => b.innerText.trim() === 'Save');

                if (saveBtn) {
                    saveBtn.focus();
                    saveBtn.click();
                    return true;
                }
                return false;
            });

            if (clicked) {
                console.log("✅ Clicked 'Save' in media modal");
                console.log("⏳ Waiting 6 seconds for save to complete...");
                await new Promise(r => setTimeout(r, 6000)); // wait for save
            } else {
                console.log("⚠️ Media 'Save' button not found (variantPrimary + aria-disabled=false + text='Save')");
            }
        } catch (e) {
            console.log("⚠️ Error clicking Media 'Save' button:", e.message);
        }

        // Exit Modal
        // User requested to click the "Exit" button.
        // Selector: button[aria-label="Exit"]
        try {
            const exitButtonSelector = 'button[aria-label="Exit"]';
            await page.waitForSelector(exitButtonSelector, { visible: true, timeout: 3000 });
            await page.click(exitButtonSelector);
            console.log("✅ Clicked 'Exit' button");
        } catch (e) {
            console.log("⚠️ 'Exit' button not found, pressing Escape");
            await page.keyboard.press('Escape');
        }

    } catch (e) {
        console.log("⚠️ Could not open media modal (Media button not found):", e.message);
    }

    // Wait for "Saved" indicator or toast. 
    await new Promise(r => setTimeout(r, 2000));
    console.log("✅ Product saved");
    await goBackToProducts(page);
}


// async function updateDescriptionWithTinyMCE(page, description) {
//     const T = 60000;
//     const sleep = (ms) => new Promise(r => setTimeout(r, ms));

//     const plain = String(description || "");
//     const html = plain
//         .replace(/\r\n/g, "\n")
//         .split("\n")
//         .map(s => s.trim())
//         .filter(Boolean)
//         .map(line => `<p>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
//         .join("");

//     console.log("🧠 Updating Description via TinyMCE (frame-evaluate, forced focus)...");

//     await page.waitForSelector('textarea[name="descriptionHtml"]', { timeout: T });

//     const start = Date.now();
//     let tries = 0;

//     while (Date.now() - start < T) {
//         tries++;

//         // always re-grab ids (Shopify remounts)
//         const info = await page.evaluate(() => {
//             const ta = document.querySelector('textarea[name="descriptionHtml"]');
//             if (!ta) return null;
//             return { id: ta.id, iframeId: `${ta.id}_ifr`, parentId: `${ta.id}_parent` };
//         });

//         if (!info) { await sleep(200); continue; }

//         // click parent to ensure editor is mounted
//         const parent = await page.$(`#${info.parentId}`);
//         if (parent) {
//             await parent.evaluate(el => el.scrollIntoView({ block: "center" }));
//             await parent.click({ delay: 30 });
//         } else {
//             await sleep(200);
//             continue;
//         }

//         // get the exact iframe
//         const iframeHandle = await page.$(`#${info.iframeId}`) || await page.$('iframe.tox-edit-area__iframe');
//         if (!iframeHandle) {
//             if (tries % 20 === 0) console.warn("⚠️ iframe not found yet");
//             await sleep(250);
//             continue;
//         }

//         const frame = await iframeHandle.contentFrame();
//         if (!frame) {
//             if (tries % 20 === 0) console.warn("⚠️ contentFrame() is null");
//             await sleep(250);
//             continue;
//         }

//         // wait for editor surface
//         const body = await frame.waitForSelector("body#tinymce", { timeout: 8000 }).catch(() => null);
//         if (!body) {
//             if (tries % 20 === 0) console.warn("⚠️ body#tinymce not ready yet");
//             await sleep(250);
//             continue;
//         }

//         // 🔥 FORCE focus inside iframe so activeEditor exists
//         await frame.click("body#tinymce", { delay: 20 }).catch(() => { });

//         // wait for tinymce activeEditor INSIDE THE FRAME
//         const ready = await frame.waitForFunction(() => {
//             const ed = window.tinymce?.activeEditor;
//             return !!(ed && ed.initialized && typeof ed.setContent === "function");
//         }, { timeout: 8000 }).catch(() => null);

//         if (!ready) {
//             if (tries % 15 === 0) {
//                 const dbg = await frame.evaluate(() => ({
//                     hasTinymce: !!window.tinymce,
//                     active: !!window.tinymce?.activeEditor,
//                     init: !!window.tinymce?.activeEditor?.initialized
//                 }));
//                 console.warn("⚠️ TinyMCE not ready in frame:", dbg);
//             }
//             await sleep(300);
//             continue;
//         }

//         // set content via activeEditor inside frame
//         const res = await frame.evaluate((html) => {
//             try {
//                 const ed = window.tinymce.activeEditor;
//                 ed.focus();
//                 ed.setContent(html, { format: "html" });
//                 ed.fire("input");
//                 ed.fire("change");
//                 ed.save();
//                 return { ok: true, len: ed.getContent({ format: "html" })?.length || 0 };
//             } catch (e) {
//                 return { ok: false, reason: e?.message || String(e) };
//             }
//         }, html);

//         if (!res.ok) {
//             console.warn("⚠️ setContent failed:", res.reason);
//             await sleep(400);
//             continue;
//         }

//         // verify from the editor itself (strongest signal)
//         const verify = await frame.evaluate(() => {
//             const ed = window.tinymce?.activeEditor;
//             return (ed?.getContent({ format: "text" }) || "").replace(/\s+/g, " ").trim();
//         });

//         if (verify && verify.length > 20) {
//             console.log(`✅ Description updated via TinyMCE. editorTextLen=${verify.length}`);
//             return true;
//         }

//         console.warn("⚠️ Editor text still empty after setContent, retrying...");
//         await sleep(400);
//     }

//     console.error("❌ Timed out updating description (TinyMCE never became ready in frame).");
//     return false;
// }
async function updateDescriptionShopifyRTE(page, descriptionHtml) {
    const T = 60000;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    const html = String(descriptionHtml || "").trim();
    if (!html) return false;

    console.log("🧠 Updating Description via Shopify RTE (iframe + hidden textarea, flexible body)...");

    await page.waitForSelector('textarea[name="descriptionHtml"]', { timeout: T });

    const start = Date.now();
    let tries = 0;

    while (Date.now() - start < T) {
        tries++;

        const info = await page.evaluate(() => {
            const ta = document.querySelector('textarea[name="descriptionHtml"]');
            if (!ta) return null;
            const id = ta.id;
            return { textareaId: id, parentId: `${id}_parent`, iframeId: `${id}_ifr` };
        });

        if (!info) { await sleep(200); continue; }

        // force mount
        const parent = await page.$(`#${info.parentId}`);
        if (parent) {
            await parent.evaluate(el => el.scrollIntoView({ block: "center" }));
            await parent.click({ delay: 30 });
        } else {
            await sleep(200);
            continue;
        }

        // iframe handle (exact id first, then fallback)
        const iframeHandle =
            (await page.$(`#${info.iframeId}`)) ||
            (await page.$("iframe.tox-edit-area__iframe")) ||
            (await page.$("iframe"));

        if (!iframeHandle) { await sleep(250); continue; }

        const frame = await iframeHandle.contentFrame();
        if (!frame) { await sleep(250); continue; }

        // ✅ Instead of body#tinymce, wait for ANY body
        const bodyOk = await frame.waitForFunction(() => {
            const b = document.body;
            // mce-content-body is common; but just having body is enough
            return !!b && (b.isContentEditable || b.classList.contains("mce-content-body") || true);
        }, { timeout: 8000 }).catch(() => null);

        if (!bodyOk) {
            if (tries % 10 === 0) console.warn("⚠️ iframe body not ready yet, retrying...");
            await sleep(300);
            continue;
        }

        // 1) write into iframe visually
        await frame.evaluate((html) => {
            const body = document.body;
            if (!body) throw new Error("iframe body missing");
            body.innerHTML = html || "<p><br></p>";
            body.dispatchEvent(new InputEvent("input", { bubbles: true, data: html }));
            body.dispatchEvent(new Event("change", { bubbles: true }));
            body.dispatchEvent(new Event("keyup", { bubbles: true }));
        }, html);

        // 2) sync hidden textarea (source of truth)
        await page.evaluate(({ html }) => {
            const ta = document.querySelector('textarea[name="descriptionHtml"]');
            if (!ta) throw new Error("descriptionHtml textarea missing");

            const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
            if (!setter) throw new Error("textarea native value setter not found");

            setter.call(ta, html);
            ta.dispatchEvent(new InputEvent("input", { bubbles: true, data: html }));
            ta.dispatchEvent(new Event("change", { bubbles: true }));
            ta.dispatchEvent(new Event("blur", { bubbles: true }));
        }, { html });

        const verifyLen = await page.evaluate(() => {
            const ta = document.querySelector('textarea[name="descriptionHtml"]');
            return (ta?.value || "").trim().length;
        });

        if (verifyLen > 20) {
            console.log(`✅ Description updated. textareaLen=${verifyLen}`);
            return true;
        }

        await sleep(300);
    }

    console.error("❌ Timed out updating description (editor never accepted content).");
    return false;
}

async function goBackToProducts(page) {
    const PRODUCTS_URL =
        "https://admin.shopify.com/store/elevatedstudiosco/products?selectedView=all";

    console.log("↩️ Returning to Products list...");
    await page.goto(PRODUCTS_URL, { waitUntil: "networkidle2" }).catch(() => { });

    // Shopify admin sometimes needs a moment to hydrate
    await new Promise(r => setTimeout(r, 1500));


    // Make sure the page is usable again (search activator is usually present)
    await page.waitForSelector('button[class*="SearchActivator"], a[href*="/products"]', {
        timeout: 30000
    });

    console.log("✅ Back on Products list.");
}


async function clickMainSaveAndWait(page, { timeout = 60000, postClickWaitMs = 2500 } = {}) {
    console.log("💾 Clicking main Save (robust)...");

    // find a visible enabled Save button by text OR aria-label
    await page.waitForFunction(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const isVisible = (b) => b.offsetParent !== null;
        const isEnabled = (b) => b.getAttribute("aria-disabled") !== "true" && !b.disabled;

        const saveBtn = btns.find(b =>
            isVisible(b) &&
            isEnabled(b) &&
            (
                b.getAttribute("aria-label")?.trim() === "Save" ||
                b.innerText?.trim() === "Save"
            )
        );
        return !!saveBtn;
    }, { timeout });

    const clicked = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const isVisible = (b) => b.offsetParent !== null;
        const isEnabled = (b) => b.getAttribute("aria-disabled") !== "true" && !b.disabled;

        const saveBtn = btns.find(b =>
            isVisible(b) &&
            isEnabled(b) &&
            (
                b.getAttribute("aria-label")?.trim() === "Save" ||
                b.innerText?.trim() === "Save"
            )
        );

        if (!saveBtn) return false;
        saveBtn.focus();
        saveBtn.click();
        return true;
    });

    if (!clicked) throw new Error("Save button not found/clickable");

    await new Promise(r => setTimeout(r, postClickWaitMs));

    // best-effort: wait for "Saved" toast or for disabled state to settle
    await page.waitForFunction(() => {
        const txt = document.body?.innerText || "";
        return txt.includes("Saved") || !txt.includes("Unsaved changes");
    }, { timeout: 15000 }).catch(() => { });

    console.log("✅ Main Save done (best-effort verified).");
}

async function setReactField(page, selector, value) {
    await page.waitForSelector(selector, { visible: true, timeout: 30000 });

    await page.evaluate(({ selector, value }) => {
        // pick the VISIBLE element if there are multiple
        const els = Array.from(document.querySelectorAll(selector));
        const el = els.find(e => e && e.offsetParent !== null) || els[0];
        if (!el) throw new Error(`Element not found: ${selector}`);

        const proto = el.tagName === "TEXTAREA"
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;

        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (!setter) throw new Error("Native value setter not found");

        // React-safe set
        setter.call(el, value);

        // Tell React/Polaris something changed
        el.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        el.dispatchEvent(new Event("blur", { bubbles: true }));
    }, { selector, value });
}


// async function updateDescriptionShopifyRichText(page, descriptionHtml) {
//     const T = 60000;
//     const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

//     console.log("🧠 Updating Description (iframe + hidden textarea sync)...");

//     // 1) Get current IDs every time (Shopify remounts)
//     const info = await page.evaluate(() => {
//         const ta = document.querySelector('textarea[name="descriptionHtml"]');
//         if (!ta) return null;
//         const id = ta.id; // e.g. product-description-ro
//         return {
//             id,
//             parentId: `${id}_parent`,
//             iframeId: `${id}_ifr`,
//         };
//     });

//     if (!info) throw new Error("descriptionHtml textarea not found");

//     // 2) Ensure editor is mounted/focused (click parent)
//     const parentSel = `#${info.parentId}`;
//     await page.waitForSelector(parentSel, { timeout: T });
//     await page.evaluate((sel) => {
//         const el = document.querySelector(sel);
//         el?.scrollIntoView({ block: "center" });
//         el?.click();
//     }, parentSel);

//     // 3) Wait for iframe and get frame
//     const iframeHandle =
//         (await page.$(`#${info.iframeId}`)) ||
//         (await page.$("iframe.tox-edit-area__iframe"));

//     if (!iframeHandle) throw new Error("TinyMCE iframe not found");

//     const frame = await iframeHandle.contentFrame();
//     if (!frame) throw new Error("iframe.contentFrame() is null");

//     // 4) Wait for body#tinymce (TinyMCE surface)
//     const bodyReady = await frame
//         .waitForSelector("body#tinymce", { timeout: 20000 })
//         .catch(() => null);

//     if (!bodyReady) throw new Error("body#tinymce not ready");

//     // 5) Write into iframe body (visual editor)
//     await frame.evaluate((html) => {
//         const body = document.querySelector("body#tinymce");
//         if (!body) throw new Error("body#tinymce missing");
//         body.innerHTML = html;

//         // fire typical change signals
//         body.dispatchEvent(new InputEvent("input", { bubbles: true }));
//         body.dispatchEvent(new Event("change", { bubbles: true }));
//     }, descriptionHtml);

//     // 6) Sync hidden textarea (Shopify source of truth) using native setter (React-safe)
//     await page.evaluate(({ html }) => {
//         const ta = document.querySelector('textarea[name="descriptionHtml"]');
//         if (!ta) throw new Error("descriptionHtml textarea missing");

//         const setter = Object.getOwnPropertyDescriptor(
//             HTMLTextAreaElement.prototype,
//             "value"
//         )?.set;
//         if (!setter) throw new Error("textarea native value setter not found");

//         setter.call(ta, html);

//         ta.dispatchEvent(new InputEvent("input", { bubbles: true, data: html }));
//         ta.dispatchEvent(new Event("change", { bubbles: true }));
//         ta.dispatchEvent(new Event("blur", { bubbles: true }));
//     }, { html: descriptionHtml });

//     // 7) Strong verification: read back textarea + editor text
//     const verify = await page.evaluate(() => {
//         const ta = document.querySelector('textarea[name="descriptionHtml"]');
//         return (ta?.value || "").trim();
//     });

//     if (!verify || verify.length < 20) {
//         console.warn("⚠️ textarea value still looks empty, retrying once after short wait...");
//         await sleep(800);
//     }

//     console.log("✅ Description updated (textarea synced).");
//     return true;
// }
