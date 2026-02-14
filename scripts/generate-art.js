const fs = require('fs');
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { GoogleGenAI } = require('@google/genai');

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
  console.error('ERROR: GEMINI_API_KEY not found in .env');
  process.exit(1);
}

const client = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
const MODEL = 'gemini-2.5-flash-image';

const ASSETS_DIR = path.join(__dirname, '..', 'public', 'assets');

const REQUEST_DELAY = 4000; // ms between requests
const MAX_RETRIES = 2;

const REFERENCE_IMAGE = path.join(
  __dirname,
  '..',
  '3840px-Pieter_Bruegel_the_Elder_-_The_Tower_of_Babel_(Vienna)_-_Google_Art_Project_-_edited.jpg'
);

const STYLE =
  'In the style of Pieter Bruegel the Elder\'s "The Tower of Babel" (1563) oil painting — ' +
  'Flemish Renaissance, warm earthy tones (sandstone, terracotta, muted greens, hazy blue sky), ' +
  'intricate architectural detail, tiny human figures, rich textures, panoramic landscape composition. ';

const assets = [
  {
    filename: 'logo.png',
    prompt:
      'A title card for a game called "The Tetris of Babel". The text should be carved into ' +
      'weathered sandstone in a Renaissance style. The stone slab sits against a hazy landscape ' +
      'background with the Tower of Babel visible in the distance. Warm earthy tones, ' +
      'oil painting texture, Flemish Renaissance style like Pieter Bruegel.',
    useReference: true,
  },
  {
    filename: 'background.png',
    prompt:
      'A wide panoramic landscape painting in the style of Pieter Bruegel the Elder, showing the ' +
      'Tower of Babel under construction — a massive spiraling stone tower with Roman-style arches ' +
      'and scaffolding, surrounded by a medieval Flemish city, harbor with ships, green countryside, ' +
      'hazy blue sky with clouds. Warm sandstone and terracotta tones. Oil painting on panel. ' +
      'Suitable as a video game background — slightly darkened and atmospheric.',
    useReference: true,
  },
  {
    filename: 'gameover.png',
    prompt:
      'A dramatic oil painting in Pieter Bruegel the Elder\'s style showing the Tower of Babel ' +
      'in ruins — the great tower crumbling and partially collapsed, stones tumbling down, ' +
      'dust clouds rising, scattered workers fleeing below. Stormy sky with dark clouds. ' +
      'Same warm earthy palette (sandstone, terracotta) but with darker, more ominous atmosphere. ' +
      'Flemish Renaissance painting style.',
    useReference: true,
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateSprite(promptDesc, outputPath, useReference = false) {
  const fullPrompt =
    `${STYLE}` +
    `Generate: ${promptDesc}. ` +
    `No UI elements, no borders. High quality oil painting style illustration.`;

  const contents = [];

  if (useReference && fs.existsSync(REFERENCE_IMAGE)) {
    const imageData = fs.readFileSync(REFERENCE_IMAGE).toString('base64');
    contents.push(
      {
        inlineData: {
          mimeType: 'image/jpeg',
          data: imageData,
        },
      },
      `Use this Pieter Bruegel painting as a style and color reference. ${fullPrompt}`
    );
  } else {
    contents.push(fullPrompt);
  }

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      if (attempt > 0) {
        console.log(`  Retry ${attempt + 1}/${MAX_RETRIES}...`);
        await sleep(REQUEST_DELAY);
      }

      const response = await client.models.generateContent({
        model: MODEL,
        contents,
        config: {
          responseModalities: ['IMAGE'],
        },
      });

      if (response.candidates && response.candidates.length > 0) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData) {
            const imageBuffer = Buffer.from(part.inlineData.data, 'base64');
            fs.writeFileSync(outputPath, imageBuffer);
            return true;
          }
        }
      }

      console.log('  No image data in response');
    } catch (err) {
      console.log(`  Error: ${err.message}`);
    }
  }

  return false;
}

async function main() {
  if (!fs.existsSync(ASSETS_DIR)) {
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
  }

  console.log(`Generating ${assets.length} assets using Gemini API (${MODEL})`);
  console.log(`Output: ${ASSETS_DIR}/`);
  console.log('='.repeat(60));

  let generated = 0;
  const failed = [];

  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    const outputPath = path.join(ASSETS_DIR, asset.filename);
    process.stdout.write(`  [${i + 1}/${assets.length}] ${asset.filename}... `);

    const success = await generateSprite(asset.prompt, outputPath, asset.useReference);

    if (success) {
      console.log('OK');
      generated++;
    } else {
      console.log('FAILED');
      failed.push(asset.filename);
    }

    if (i < assets.length - 1) {
      await sleep(REQUEST_DELAY);
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log(`Done! ${generated}/${assets.length} assets generated.`);
  if (failed.length > 0) {
    console.log(`Failed (${failed.length}): ${failed.join(', ')}`);
  }
  console.log(`Output directory: ${ASSETS_DIR}/`);
}

main();
