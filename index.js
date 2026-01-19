
import puppeteer from "puppeteer-extra";
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import readline from "readline";
import fs from "fs";
import csv from "csv-parser";
import { searchAndOpen, extractData, updateProduct } from "./src/shopify.js";
import { generateMetadata } from "./src/ai.js";

puppeteer.use(StealthPlugin());

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

function waitForEnter(message = "Press ENTER to continue...") {
    return new Promise(resolve => {
        rl.question(message, () => resolve());
    });
}

function loadProducts(filePath) {
    return new Promise((resolve, reject) => {
        const results = [];
        fs.createReadStream(filePath)
            .pipe(csv({ headers: false })) // Assuming no header based on user file view
            .on('data', (data) => {
                // data will be an object like { '0': 'MCM Visetos...' } if header: false
                const val = Object.values(data)[0];
                if (val) results.push(val);
            })
            .on('end', () => {
                resolve(results);
            })
            .on('error', reject);
    });
}

(async () => {
    // 1. Setup
    const browser = await puppeteer.launch({
        executablePath: "C:\\Users\\user\\.cache\\puppeteer\\chrome\\win64-141.0.7390.54\\chrome-win64\\chrome.exe",
        headless: false,
        defaultViewport: null,
        args: [
            "--start-maximized",
            "--disable-blink-features=AutomationControlled"
        ]
    });

    const page = await browser.newPage();

    // 2. Login
    console.log("🚀 Navigating to Shopify Login...");
    await page.goto("https://accounts.shopify.com/lookup", {
        waitUntil: "networkidle2"
    });

    console.log("🛑 Login manually in the browser window.");
    await waitForEnter("✅ Once you are logged in and ready, press ENTER here to start automation...");

    // 3. Navigate to Products
    console.log("📂 Going to Products page...");
    await page.goto(
        "https://admin.shopify.com/store/elevatedstudiosco/products?selectedView=all",
        { waitUntil: "networkidle2" }
    );

    // 4. Load Products
    const products = await loadProducts("elevatedstudiolisting.csv");
    console.log(`📋 Loaded ${products.length} products from CSV.`);

    // 5. Loop
    for (let i = 0; i < products.length; i++) {
        const productName = products[i];
        console.log(`\n--- [${i + 1}/${products.length}] Processing: ${productName} ---`);

        try {
            // Search and Open
            const opened = await searchAndOpen(page, productName);
            // await new Promise(r => setTimeout(r, 2000)); // let Shopify hydrate
            if (!opened) continue;
            // Extract
            const { title, base64Image } = await extractData(page);
            if (!base64Image) {
                console.log("⚠️ No image found to generate metadata. Skipping.");
                continue;
            }

            // Generate AI Metadata
            console.log("🧠 Generating AI metadata...");
            const metadata = await generateMetadata(title, base64Image);

            // Update Shopify
            await updateProduct(page, metadata);

        } catch (err) {
            console.error(`❌ Error processing ${productName}:`, err);
        }

        // Small pause between products to be safe
        await new Promise(r => setTimeout(r, 2000));
    }

    console.log("\n🎉 All products processed!");
    await browser.close();
    process.exit(0);
})();
