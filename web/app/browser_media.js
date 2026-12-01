// Independently implemented MIT browser attachment adapter for official TDWeb.
// Browser File objects are passed to TDWeb's inputFileBlob; no data is sent to
// a dyrakDGram backend or converted to data URLs. This is a bounded alpha path.
export const MAX_BROWSER_UPLOAD_BYTES = 20 * 1024 * 1024;
const MIME_TYPES = Object.freeze({
  photo: Object.freeze(["image/jpeg", "image/png", "image/webp"]),
  video: Object.freeze(["video/mp4", "video/webm"]),
  audio: Object.freeze(["audio/mpeg", "audio/mp4", "audio/ogg", "audio/wav", "audio/x-wav"]),
  animation: Object.freeze(["image/gif"])
});
export const BROWSER_FILE_ACCEPT = Object.freeze({
  document: "",
  photo: "image/jpeg,image/png,image/webp",
  video: "video/mp4,video/webm",
  audio: "audio/mpeg,audio/mp4,audio/ogg,audio/wav,audio/x-wav",
  animation: "image/gif"
});
const CATEGORIES = new Set(Object.keys(BROWSER_FILE_ACCEPT));
const INPUT_TYPES = Object.freeze({
  inputMessageDocument: ["document", "document"],
  inputMessagePhoto: ["photo", "photo"],
  inputMessageVideo: ["video", "video"],
  inputMessageAudio: ["audio", "audio"],
  inputMessageAnimation: ["animation", "animation"]
});
const caption = () => ({"@type": "formattedText", text: "", entities: []});

export function validateBrowserAttachment(file, kind) {
  if (!CATEGORIES.has(kind)) throw new Error("Неподдържан тип прикачен файл.");
  // A real File also inherits Blob, and TDWeb uses File's name for upload.
  if (typeof Blob === "undefined" || !(file instanceof Blob) ||
      typeof file.name !== "string" ||
      !file.name || file.name.length > 200 ||
      file.name === "." || file.name === ".." ||
      /[/\\\x00-\x1f\x7f]/.test(file.name) ||
      !Number.isSafeInteger(file.size) || file.size < 1 ||
      file.size > MAX_BROWSER_UPLOAD_BYTES) {
    throw new Error("Невалиден файл или размер над 20 MiB.");
  }
  if (kind !== "document" && !MIME_TYPES[kind].includes(file.type)) {
    throw new Error("Форматът на файла не съответства на избрания тип.");
  }
  return true;
}

export function buildBrowserMediaMessage(chatId, kind, file) {
  if (!Number.isSafeInteger(chatId) || chatId === 0)
    throw new Error("Избери валиден Telegram разговор.");
  validateBrowserAttachment(file, kind);
  const input = {"@type": "inputFileBlob", name: file.name, data: file};
  let message;
  if (kind === "document") {
    message = {"@type": "inputMessageDocument", document: input,
      thumbnail: null, disable_content_type_detection: true, caption: caption()};
  } else if (kind === "photo") {
    message = {"@type": "inputMessagePhoto", photo: input,
      added_sticker_file_ids: [], width: 0, height: 0,
      caption: caption(), show_caption_above_media: false, has_spoiler: false};
  } else if (kind === "video") {
    message = {"@type": "inputMessageVideo", video: input,
      duration: 0, width: 0, height: 0, supports_streaming: true,
      caption: caption(), show_caption_above_media: false, has_spoiler: false};
  } else if (kind === "audio") {
    message = {"@type": "inputMessageAudio", audio: input,
      album_cover_thumbnail: null, duration: 0, title: "", performer: "",
      caption: caption()};
  } else {
    message = {"@type": "inputMessageAnimation", animation: input,
      duration: 0, width: 0, height: 0, added_sticker_file_ids: [],
      caption: caption(), show_caption_above_media: false, has_spoiler: false};
  }
  return {"@type": "sendMessage", chat_id: chatId, input_message_content: message};
}

function sameStructure(actual, expected) {
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== "object" || typeof expected !== "object")
    return false;
  if (Array.isArray(actual) !== Array.isArray(expected)) return false;
  const keys = Object.keys(actual).sort(), reference = Object.keys(expected).sort();
  if (keys.length !== reference.length || keys.some((key, index) => key !== reference[index]))
    return false;
  return keys.every(key => sameStructure(actual[key], expected[key]));
}

// The request validator checks every field, including payment/schedule flags.
// A caller cannot inject arbitrary user-supplied request JSON for media.
export function validateBrowserMediaRequest(request) {
  if (request?.["@type"] !== "sendMessage" || !request.input_message_content)
    throw new Error("Невалидна браузърна медийна заявка.");
  if (Object.keys(request).some(k => !["@type", "@extra", "chat_id", "input_message_content"].includes(k)))
    throw new Error("Неразрешени параметри за изпращане на файл.");
  if (request["@extra"] !== undefined &&
      (typeof request["@extra"] !== "string" ||
       request["@extra"].length > 64 ||
       /[\x00-\x1f\x7f]/.test(request["@extra"])))
    throw new Error("Невалиден идентификатор на заявката.");
  const content = request.input_message_content;
  const entry = INPUT_TYPES[content["@type"]];
  if (!entry) throw new Error("Неподдържан браузърен медиен формат.");
  const [kind, field] = entry;
  const input = content[field];
  if (!input || input["@type"] !== "inputFileBlob" ||
      !Object.prototype.hasOwnProperty.call(input, "data"))
    throw new Error("За браузъра е необходим истински избран файл.");
  validateBrowserAttachment(input.data, kind);
  if (input.name !== input.data.name)
    throw new Error("Името на файла е подменено.");
  const expected = buildBrowserMediaMessage(request.chat_id, kind, input.data);
  if (!sameStructure(content, expected.input_message_content))
    throw new Error("Неподдържани или опасни параметри на медийно съобщение.");
  return true;
}

// All file UI strings are local; no outside translation service sees names.
const MEDIA_UI = Object.freeze({
  bg: Object.freeze({
    hint: "🌐 Файл през TDWeb: до 20 MiB, ръчно потвърждение, без качване към сървър на dyrakDGram.",
    confirm: "Да изпратя избрания файл?",
    queued: "Файлът е подаден към TDWeb. Изчаква се потвърждение от Telegram.",
    changed: "Избери отново файла след смяна на разговора или влизане."
  }),
  en: Object.freeze({
    hint: "🌐 File via TDWeb: up to 20 MiB, explicit confirmation, no upload to a dyrakDGram server.",
    confirm: "Send the selected file?",
    queued: "The file was submitted to TDWeb. Telegram delivery has not been confirmed.",
    changed: "Select the file again after switching chats or signing in."
  }),
  ru: Object.freeze({
    hint: "🌐 Файл через TDWeb: до 20 МиБ, отправка только с подтверждением, без загрузки на сервер dyrakDGram.",
    confirm: "Отправить выбранный файл?",
    queued: "Файл передан TDWeb. Доставка в Telegram ещё не подтверждена.",
    changed: "Выберите файл заново после смены чата или входа."
  })
});
export function browserMediaText(key, locale = "bg") {
  return (MEDIA_UI[locale] || MEDIA_UI.bg)[key] || MEDIA_UI.bg[key] || "";
}
