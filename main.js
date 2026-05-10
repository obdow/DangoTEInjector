let font = null;
let sb3File = null;
let sb3Name = "project.sb3";

const charset = " ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789`~!@#$%^&*()-_=+[{]}\\|;:\"',<.>/?";
const spriteName = "Dango_TE";
const fontSize = 32;

/* ========================= */
/*      START PROCESS        */
/* ========================= */

function startInjection() {

    const fontInput = document.getElementById("fontFile").files[0];
    const sb3Input = document.getElementById("sb3File").files[0];

    if (!fontInput || !sb3Input) {
        alert("Please select both a font file and an sb3 file.");
        return;
    }

    sb3Name = sb3Input.name;

    loadFont(fontInput)
        .then(() => loadSb3(sb3Input))
        .then(processProject)
        .catch(err => {
            console.error(err);
            alert("An error occurred. Check console.");
        });
}

/* ========================= */
/*      LOAD FONT            */
/* ========================= */

function loadFont(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = function() {
            try {
                font = opentype.parse(reader.result);
                resolve();
            } catch (e) {
                reject("Invalid font file.");
            }
        };

        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

/* ========================= */
/*      LOAD SB3             */
/* ========================= */

function loadSb3(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = function() {
            JSZip.loadAsync(reader.result)
                .then(resolve)
                .catch(() => reject("Invalid sb3 file."));
        };

        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

/* ========================= */
/*      MAIN INJECTION       */
/* ========================= */

function processProject(zip) {

    const mode = document.querySelector('input[name="mode"]:checked').value;

    zip.file("project.json").async("string").then(projectData => {

        const project = JSON.parse(projectData);
        const sprite = project.targets.find(t => t.name === spriteName);

        if (!sprite) {
            alert("Sprite not found: " + spriteName);
            return;
        }

        if (!sprite.lists) sprite.lists = {};

        /* ===== FIND OR CREATE WIDTHS LIST ===== */

        let widthListId = Object.keys(sprite.lists).find(
            id => sprite.lists[id][0] === "widths"
        );

        if (!widthListId) {
            widthListId = "widths_" + Date.now();
            sprite.lists[widthListId] = ["widths", []];
        }

        /* ===== REPLACE MODE ===== */

        if (mode === "replace") {

            // Keep first 2 default costumes
            sprite.costumes = sprite.costumes.slice(0, 2);

            // Reset widths list
            sprite.lists[widthListId][1] = [];

            // Add dummy widths for first 2 costumes
            sprite.lists[widthListId][1].push(0);
            sprite.lists[widthListId][1].push(0);
        }

        /* ===== APPEND MODE ===== */

        if (mode === "append") {

            // Ensure list length matches costume count
            while (sprite.lists[widthListId][1].length < sprite.costumes.length) {
                sprite.lists[widthListId][1].push(0);
            }
        }

        /* ===== GENERATE CHARACTERS ===== */

        charset.split("").forEach(char => {

            const glyph = font.charToGlyph(char);
            const scale = fontSize / font.unitsPerEm;
            const advanceWidth = glyph.advanceWidth * scale;

            // Render the path at a temporary origin so we can measure its real bounds
            const tempPath = font.getPath(char, 0, 180, fontSize);
            const bbox = tempPath.getBoundingBox();

            // Offset so the leftmost ink (bbox.x1) lands exactly on x=240 (the centerline).
            // No whitespace remains between the centerline and the character's left edge.
            const offsetX = 240 - bbox.x1;

            // Width is the visible glyph width from the centerline to the right edge of the ink.
            // Falls back to advanceWidth for whitespace glyphs (where bbox is empty/invalid).
            const inkWidth = bbox.x2 - bbox.x1;
            const width = Math.round(isFinite(inkWidth) && inkWidth > 0 ? inkWidth : advanceWidth);

            const path = font.getPath(char, offsetX, 180, fontSize).toPathData(3);

            const svg = `
<svg width="480" height="360" xmlns="http://www.w3.org/2000/svg">
    <rect width="480" height="360" fill-opacity="0"/>
    <path fill="#F00" d="${path}"/>
</svg>`;

            const md5 = CryptoJS.MD5(svg).toString();

            sprite.costumes.push({
                assetId: md5,
                name: char + "_" + font.names.fullName.en,
                md5ext: md5 + ".svg",
                dataFormat: "svg",
                bitmapResolution: 1,
                rotationCenterX: 240,
                rotationCenterY: 180
            });

            zip.file(md5 + ".svg", svg);

            // Width index matches costume number
            sprite.lists[widthListId][1].push(width);
        });

        /* ===== SAVE PROJECT ===== */

        zip.file("project.json", JSON.stringify(project));

        zip.generateAsync({ type: "base64" })
            .then(data => download(data));
    });
}

/* ========================= */
/*      DOWNLOAD RESULT      */
/* ========================= */

function download(base64) {

    const link = document.createElement("a");
    link.href = "data:application/zip;base64," + base64;
    link.download = sb3Name;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    alert("Injection complete!");
}
