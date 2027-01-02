import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import {assertAssetReference} from './asset-reference-test.mjs';
import {canonicalSource} from '../registration-domain/build.mjs';
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pagePath = path.join(root, "register.html");
const scriptPath = path.join(root, "register.js");
const stylePath = path.join(root, "register.css");

assert.ok(fs.existsSync(pagePath), "register.html must exist");
assert.ok(fs.existsSync(scriptPath), "register.js must exist");
assert.ok(fs.existsSync(stylePath), "register.css must exist");

// The separate registration publisher may read a commit before generated root
// markup is committed. Validate exactly the canonical page it will publish.
const page = canonicalSource();
const script = fs.readFileSync(scriptPath, "utf8");
const style = fs.readFileSync(stylePath, "utf8");
const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");

assert.match(page, /<meta name="robots" content="noindex,nofollow,noarchive"\s*\/>/);
assert.match(page, /<title>Register \| TLPT\.org<\/title>/);
assert.match(page, /action="https:\/\/formsubmit\.co\/blanchettemr@gmail\.com"/);
assert.match(page, /method="post"/);
assert.match(page, /enctype="multipart\/form-data"/);
assert.match(page, /id="avatar-photos" name="attachment" type="file"/, "Avatar photos must use FormSubmit's documented attachment field");
assert.match(page, /name="_next" value="https:\/\/tlpt\.org\/register\.html\?submitted=1"/);
assert.match(page, /name="_captcha" value="true"/);
assert.match(page, /name="_honey"/);
assert.match(page, /name="attachment"[^>]+multiple[^>]+required/);
assert.match(page, /name="Public profile consent"[^>]+required/);
assert.match(page, /name="AI likeness consent"[^>]+required/);
assert.match(page, /name="League humor acknowledged"[^>]+required/);
assert.match(page, /name="Registration packet version" value="4"/);
const sizeSelect = page.match(/<select id="tshirt-size"[^>]*>[\s\S]*?<\/select>/)?.[0];
assert.ok(sizeSelect);
assert.doesNotMatch(sizeSelect, /\b(required|name)=|\brequired\b/);
assert.match(sizeSelect, /<option value="">/);
assert.match(sizeSelect, /<option>2XL<\/option>/);
const avatarStep = page.match(/<fieldset[^>]+data-register-step="1"[\s\S]*?<\/fieldset>/)?.[0] || "";
assert.equal((avatarStep.match(/<(?:input|textarea)\b/g) || []).length, 2, "Avatar step must contain only photo upload and one brief field");
assert.match(avatarStep, /<textarea id="avatar-brief" name="Avatar brief"[^>]+required/);
assert.match(avatarStep, /at least three details, separated by commas or new lines/);
assert.match(avatarStep, /your hometown or city of birth/);
assert.doesNotMatch(avatarStep, /surprise me/i);
assert.doesNotMatch(page, /id="(?:features-preserve|avatar-clothing|avatar-interests|avatar-props|avatar-setting|avatar-expression|avatar-must-have|avatar-avoid)"/);
assert.match(page, /id="registration-packet" name="Registration packet JSON"/);
assert.match(page, /ready-to-review player file/);
assertAssetReference(page, 'register.css');
assertAssetReference(page, 'register.js');
assert.match(page, /<label for="invited-by">Who vouched for you\?/);
assert.match(page, /id="invited-by" name="Vouched for by"/);
assert.doesNotMatch(page, /Who invited you\?/);
assert.ok(script.includes('["Vouched for by", valueOf("invited-by")]'));
assert.match(page, /src="images\/players\/bostnmike\.jpg"/);
assert.match(page, /alt="BostnMike, the TLPT commissioner"/);
assert.doesNotMatch(page, /A welcome from The Commish/);
assert.match(page, /Welcome to TLPT! If you made it this far, you clearly know someone cool\./);
assert.match(page, /This brief reg form gives me what I need to build your profile, create your avatar, and track league results\./);
assert.match(page, /If this feels like overkill for a weekend poker league, you clearly haven’t checked out the rest of the site\./);
assert.equal((page.match(/data-register-step=/g) || []).length, 3, "Register must remain a three-step form");
assert.equal((page.match(/data-progress-step=/g) || []).length, 3, "Register progress must show three steps");
assert.match(page, /register-progress-chip[^>]*aria-hidden="true"><img class="register-progress-chip-image" src="images\/site\/chip-T-25000\.png"/);
assert.match(page, /register-progress-chip[^>]*aria-hidden="true"><img class="register-progress-chip-image" src="images\/site\/chip-T-1000\.png"/);
assert.match(page, /register-progress-chip[^>]*aria-hidden="true"><img class="register-progress-chip-image" src="images\/site\/chip-T-25\.png"/);
assert.equal((page.match(/class="register-progress-chip-image"/g) || []).length, 3);
assert.equal((page.match(/class="register-progress-chip-image"[^>]+width="34" height="34"/g) || []).length, 3);
assert.match(page, /<span class="sr-only">Step 1: <\/span>Name &amp; Contact/);
assert.match(page, /<span class="sr-only">Step 2: <\/span>Avatar/);
assert.match(page, /<span class="sr-only">Step 3: <\/span>Review/);
assert.match(page, /id="first-name" name="First name"[^>]+required/);
assert.match(page, /id="last-name" name="Last name"[^>]+required/);
assert.match(page, /id="nickname" name="Nickname"/);
assert.match(page, /id="registration-email" name="email" type="email"[^>]+required/);
assert.match(page, /id="registration-phone" name="Mobile number" type="tel"[^>]+required/);
assert.match(page, /placeholder="\(555\) 123-4567"/);
assert.ok(page.includes('pattern="\\([0-9]{3}\\) [0-9]{3}-[0-9]{4}"'));
assert.match(page, /TLPT uses a group chat for game invitations, schedule updates, and day-of reminders\./);
assert.doesNotMatch(page, /Name pronunciation|Nicknames or alternate spellings|name="Pronouns"|Preferred contact method|Which games usually work|Usual availability|Table persona|Poker experience|Self-described playing style|Player catchphrase/);
assert.doesNotMatch(page, /About 3–4 minutes|Private link • Commissioner review|register-intake-meta|Moderated intake|register-secure-note/);
assert.match(page, /Review &amp; the table handshake/);
assert.match(page, /Put my poker name on the board\./);
assert.match(page, /appear publicly on TLPT\.org/);
assert.match(page, /publicly show an AI-illustrated player avatar/);
assert.match(page, /reference photos themselves stay off the site/);
assert.match(page, /friendly roasting/);
assert.match(page, /<h2 id="register-confirmation-title">The books are being reviewed\.<\/h2>/);
assert.match(page, /BostnMike \(aka The Commish\) will review your details and confirm whether you’re officially “A Friend of Ours\.”/);
assert.match(page, /Until then, consider yourself a promising associate\./);
assert.match(page, /Once you get the nod, he’ll create your player identity, prepare your avatar, and add you to the roster before your first official appearance\./);
assert.match(page, /No ring-kissing, blood oaths or saint burning required\.<br \/>A timely RSVP wouldn’t hurt\./);
const confirmationMarkup = page.match(/<section class="register-confirmation"[\s\S]*?<\/main>/)?.[0] || "";
assert.match(confirmationMarkup, /id="register-confirmation"[^>]*hidden/);
assert.match(confirmationMarkup, /src="images\/site\/norm-registration-red-tracksuit\.webp"[^>]+alt="Cartoon Norm in a red tracksuit, white sneakers, and gold pinky rings"/);
assert.match(confirmationMarkup, /src="images\/site\/tlpt-rsvp-qr\.png"/);
assert.match(confirmationMarkup, /href="https:\/\/tlpt-rsvp\.tlpt-bostnmike\.workers\.dev\/"/);
assert.match(confirmationMarkup, /Get the RSVP App/);
assert.match(confirmationMarkup, /Add to Home Screen/);
assert.match(confirmationMarkup, /href="rsvp-app\.html" target="_blank" rel="noopener noreferrer"/);
assert.match(confirmationMarkup, /Your name will appear after The Commish approves your file and adds you to the roster\./);
assert.match(confirmationMarkup, /<h3 id="register-videos-title">A few helpful videos<\/h3>/);
assert.deepEqual([...confirmationMarkup.matchAll(/class="register-video-card" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]+)" target="_blank" rel="noopener noreferrer"/g)].map(match => match[1]), ['KUArnlk48KQ','WFy0mP9u0Bw','0ioNSdNGmME']);
assert.match(confirmationMarkup, /<strong>How to Install<\/strong>/);
assert.match(confirmationMarkup, /<strong>Order Coffee Ahead<\/strong>/);
assert.match(confirmationMarkup, /<strong>The ICM Chop<\/strong>/);
assert.doesNotMatch(confirmationMarkup, /autoplay|<iframe|<video|<audio|commish=|private.*key/i);
assert.ok(fs.existsSync(path.join(root, 'images/site/norm-registration-red-tracksuit.webp')));
assert.ok(fs.existsSync(path.join(root, 'images/site/tlpt-rsvp-qr.png')));
assert.match(style, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);

const nav = page.match(/<nav class="nav">([\s\S]*?)<\/nav>/)?.[1] || "";
assert.doesNotMatch(nav, /href="register\.html"/, "Register must remain unlisted in navigation");
assert.doesNotMatch(sitemap, /register\.html/, "Register must remain outside the sitemap");

for (const filename of fs.readdirSync(root).filter(name => name.endsWith(".html") && name !== "register.html")) {
  const source = fs.readFileSync(path.join(root, filename), "utf8");
  assert.doesNotMatch(source, /href=["'](?:\.\/)?register\.html(?:[?#][^"']*)?["']/, `${filename} must not link to Register`);
}

assert.match(script, /10 \* 1024 \* 1024/);
assert.match(script, /files\.length > 4/);
assert.match(script, /images\/players\/\$\{slug\}\.jpg/);
assert.match(script, /query\.get\("submitted"\) === "1"/);
assert.match(script, /schemaVersion:4/);
assert.match(script, /brief:valueOf\("avatar-brief"\)/);
assert.ok(script.includes('["Avatar brief", valueOf("avatar-brief")]'), "Review must show the same combined brief sent in the packet");
assert.match(script, /firstName:valueOf|const firstName = valueOf/);
assert.match(script, /lastName:valueOf|const lastName = valueOf/);
assert.doesNotMatch(script, /valueOf\("pronunciation"\)|valueOf\("pronouns"\)|valueOf\("nicknames"\)/);
assert.match(script, /const validateEmail =/);
assert.match(script, /completeEmail = \/\^\[\^\\s@\]\+@/);
assert.doesNotMatch(script, /checkedValue\("Preferred contact method"\)|checkedValue\("Usual availability"\)/);
assert.match(script, /status:"pending-review"/);
assert.match(script, /publicProfileDraft:/);
assert.match(script, /referenceFiles:Array\.from/);
assert.match(script, /JSON\.stringify\(packet\)/);
new vm.Script(script, { filename:"register.js" });

// Exercise the production serialization hook: every selected photo must
// survive under a distinct field, while the JSON and other answers stay intact.
const formListeners = new Map();
const phoneListeners = new Map();
const mockPhone = {
  value:"",
  selectionStart:0,
  validationMessage:"",
  setCustomValidity(message) { this.validationMessage = message; },
  setSelectionRange(start) { this.selectionStart = start; },
  addEventListener:(name, handler) => phoneListeners.set(name, handler),
};
const mockForm = {
  querySelectorAll:() => [],
  querySelector:() => null,
  addEventListener:(name, handler) => formListeners.set(name, handler),
};
const mockFields = new Map([
  ["registration-packet", {value:""}],
  ["avatar-brief", {
    value:'Bruins jersey, a smile & Boston.\nAvoid Yankees gear; keep my glasses.',
    validationMessage:"",
    setCustomValidity(message) { this.validationMessage = message; },
    addEventListener:(name, handler) => avatarBriefListeners.set(name, handler),
  }],
  ["avatar-photos", {
    files:[new File(["photo-one"], "front.png", {type:"image/png"}), new File(["photo-two"], "smiling.jpg", {type:"image/jpeg"})],
    addEventListener:() => {},
  }],
]);
const avatarBriefListeners = new Map();
vm.runInNewContext(script, {
  document:{
    getElementById:id => id === "register-form" ? mockForm : id === "registration-phone" ? mockPhone : mockFields.get(id) || null,
    querySelectorAll:() => [],
    querySelector:() => null,
  },
  window:{location:{search:""}, addEventListener:() => {}},
  URLSearchParams,
  File,
  CSS:{escape:value => value},
});
const packet = JSON.parse(mockFields.get("registration-packet").value);
assert.equal(packet.contact.tshirtSize, undefined);
mockFields.set("tshirt-size", {value:"2XL"});
formListeners.get("change")();
const sized = JSON.parse(mockFields.get("registration-packet").value);
assert.equal(sized.contact.tshirtSize, "2XL");
assert.deepEqual(sized.publicProfileDraft, packet.publicProfileDraft);
assert.deepEqual(sized.identity, packet.identity);
assert.deepEqual(sized.avatar, packet.avatar);
mockFields.get("tshirt-size").value = "";
formListeners.get("change")();
assert.equal(JSON.parse(mockFields.get("registration-packet").value).contact.tshirtSize, undefined);
assert.equal(packet.schemaVersion, 4);
assert.equal(packet.status, "pending-review");
assert.equal(packet.avatar.brief, mockFields.get("avatar-brief").value, "Preserve the whole brief, including newlines and exclusions");
assert.deepEqual(packet.avatar.referenceFiles.map(file => file.name), ["front.png", "smiling.jpg"]);
assert.deepEqual(Object.keys(packet.avatar).sort(), ["brief", "referenceFiles"], "Do not leave phantom questions in the new packet");
const briefInput = mockFields.get("avatar-brief");
for (const answer of ["", "Surprise me", "Boston, Bruins", "Boston, boston, BOSTON", ", ;\n", "a, b, c"]) {
  briefInput.value = answer;
  avatarBriefListeners.get("input")();
  assert.match(briefInput.validationMessage, /at least three different details/, `Reject an incomplete brief: ${answer}`);
}
for (const answer of ["Born in Boston, Bruins fan, love golf", "Boston\nBruins\nBaseball cap", "Boston; Bruins; golf", "Boston, Bruins, golf, no Yankees gear"]) {
  briefInput.value = answer;
  avatarBriefListeners.get("input")();
  formListeners.get("input")();
  assert.equal(briefInput.validationMessage, "", `Accept three or more details: ${answer}`);
  assert.equal(JSON.parse(mockFields.get("registration-packet").value).avatar.brief, answer);
}

for (const raw of ["2025550100", "202-555-0100", "(202) 555-0100", "+1 (202) 555-0100", "12025550100", "202.555.0100"]) {
  mockPhone.value = raw;
  mockPhone.selectionStart = raw.length;
  phoneListeners.get("input")();
  assert.equal(mockPhone.value, "(202) 555-0100", `Normalize pasted/typed phone: ${raw}`);
  assert.equal(mockPhone.validationMessage, "");
  assert.equal(mockPhone.selectionStart, 14);
}
for (const raw of ["202", "202555010", "202555010099", "+44 2071234567"]) {
  mockPhone.value = raw;
  mockPhone.selectionStart = raw.length;
  phoneListeners.get("input")();
  assert.match(mockPhone.validationMessage, /10-digit mobile number/);
  assert.equal(mockPhone.value.replace(/\D/g, ""), raw.replace(/\D/g, ""), "Never discard excess digits to fabricate a valid number");
}
mockPhone.value = "2026550100";
mockPhone.selectionStart = 4;
phoneListeners.get("input")();
assert.equal(mockPhone.value, "(202) 655-0100");
assert.equal(mockPhone.selectionStart, 7, "Editing in the middle should not jump to the end");
mockPhone.value = "";
mockPhone.selectionStart = 0;
phoneListeners.get("input")();
assert.equal(mockPhone.value, "");
assert.equal(mockPhone.validationMessage, "", "Empty input is handled by the required attribute");
mockPhone.value = "2025550100";
phoneListeners.get("blur")();
assert.equal(mockPhone.value, "(202) 555-0100", "Normalize autofilled values on blur as well");

for (const photoCount of [1, 2, 4]) {
  const data = new FormData();
  const photos = Array.from({length:photoCount}, (_, index) =>
    new File([`photo-${index}`], `reference-${index + 1}.png`, {type:"image/png"}));
  photos.forEach(photo => data.append("attachment", photo));
  data.append("Registration packet JSON", '{"status":"pending-review"}');
  formListeners.get("formdata")({formData:data});
  const uploaded = Array.from(data.entries()).filter(([, value]) => value instanceof File);
  assert.equal(uploaded.length, photoCount, "Every photo must survive serialization");
  assert.equal(new Set(uploaded.map(([name]) => name)).size, photoCount, "Each photo needs a unique multipart name");
  assert.deepEqual(uploaded.map(([, file]) => file.name), photos.map(file => file.name));
  assert.equal(data.get("Registration packet JSON"), '{"status":"pending-review"}');
}

console.log("Hidden registration page checks passed.");
