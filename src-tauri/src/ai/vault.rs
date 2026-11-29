use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "luminaflow";

pub const SUPPORTED_PROVIDERS: &[&str] = &["gemini", "openrouter", "nvidia_nim", "grok"];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderKeyStatus {
    pub provider: String,
    pub configured: bool,
}

pub fn normalize_provider(provider: &str) -> Result<String, String> {
    let p = provider.trim().to_lowercase();
    if SUPPORTED_PROVIDERS.contains(&p.as_str()) {
        Ok(p)
    } else {
        Err(format!("Unsupported AI provider: {provider}"))
    }
}

pub fn set_api_key(provider: &str, api_key: &str) -> Result<(), String> {
    let p = normalize_provider(provider)?;
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return delete_api_key(&p);
    }
    let entry = keyring::Entry::new(KEYRING_SERVICE, &p)
        .map_err(|e| format!("Keyring init error: {e}"))?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Keyring save error: {e}"))
}

pub fn get_api_key(provider: &str) -> Option<String> {
    let p = normalize_provider(provider).ok()?;
    let entry = keyring::Entry::new(KEYRING_SERVICE, &p).ok()?;
    entry.get_password().ok().filter(|s| !s.trim().is_empty())
}

pub fn delete_api_key(provider: &str) -> Result<(), String> {
    let p = normalize_provider(provider)?;
    let entry = keyring::Entry::new(KEYRING_SERVICE, &p)
        .map_err(|e| format!("Keyring init error: {e}"))?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("Keyring delete error: {e}")),
    }
}

pub fn list_provider_statuses() -> Vec<ProviderKeyStatus> {
    SUPPORTED_PROVIDERS
        .iter()
        .map(|p| ProviderKeyStatus {
            provider: (*p).to_string(),
            configured: get_api_key(p).is_some(),
        })
        .collect()
}
