# dyrak-id: normalize-draft
# dyrak-name: Normalize Draft
# dyrak-version: 1.0.0
# User-created plugin for local text cleanup. No imports or Telegram actions.
def transform(text):
    cleaned = text.strip()
    if cleaned.startswith("Здравей"):
        return cleaned.replace("  ", " ") + " 👋"
    return cleaned.replace("  ", " ")
