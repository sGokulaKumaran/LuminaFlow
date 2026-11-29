//! Persistent registry for user-configured External API Providers
//! (OpenAI-Compatible, Google Gemini, and Anthropic Claude).
//! Non-secret metadata is saved in `%APPDATA%\LuminaFlow\ai_providers.json`;
//! secret API keys are stored in the OS Credential Manager via `vault`.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

use super::local_sidecar::luminaflow_data_dir;
use super::vault::{delete_api_key, get_api_key, set_api_key};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredProvider {
    pub id: String,
    pub name: String,
    /// "openai_compat" | "gemini" | "anthropic"
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExternalAiProvider {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
    pub has_api_key: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveExternalProviderInput {
    pub id: Option<String>,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub model_id: String,
    pub api_key: Option<String>,
}

fn providers_path() -> PathBuf {
    luminaflow_data_dir().join("ai_providers.json")
}

fn vault_key_for(id: &str) -> String {
    format!("provider_{id}")
}

fn load_stored_providers() -> Vec<StoredProvider> {
    let Ok(raw) = fs::read_to_string(providers_path()) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<StoredProvider>>(&raw).unwrap_or_default()
}

fn save_stored_providers(list: &[StoredProvider]) -> Result<(), String> {
    fs::create_dir_all(luminaflow_data_dir())
        .map_err(|e| format!("Failed to create LuminaFlow data dir: {e}"))?;
    let json = serde_json::to_string_pretty(list)
        .map_err(|e| format!("Failed to serialize providers: {e}"))?;
    fs::write(providers_path(), json).map_err(|e| format!("Failed to write providers: {e}"))
}

pub fn list_external_providers() -> Vec<ExternalAiProvider> {
    load_stored_providers()
        .into_iter()
        .map(|p| {
            let has_key = get_api_key(&vault_key_for(&p.id)).is_some();
            ExternalAiProvider {
                id: p.id,
                name: p.name,
                kind: p.kind,
                base_url: p.base_url,
                model_id: p.model_id,
                has_api_key: has_key,
            }
        })
        .collect()
}

pub fn get_external_provider(id: &str) -> Option<(ExternalAiProvider, Option<String>)> {
    let found = load_stored_providers().into_iter().find(|p| p.id == id)?;
    let key = get_api_key(&vault_key_for(&found.id));
    let dto = ExternalAiProvider {
        id: found.id,
        name: found.name,
        kind: found.kind,
        base_url: found.base_url,
        model_id: found.model_id,
        has_api_key: key.is_some(),
    };
    Some((dto, key))
}

pub fn save_external_provider(
    input: SaveExternalProviderInput,
) -> Result<Vec<ExternalAiProvider>, String> {
    let name = input.name.trim().to_string();
    let kind = input.kind.trim().to_lowercase();
    let base_url = input.base_url.trim().trim_end_matches('/').to_string();
    let model_id = input.model_id.trim().to_string();

    if name.is_empty() {
        return Err("Provider name cannot be empty.".to_string());
    }
    if !matches!(kind.as_str(), "openai_compat" | "gemini" | "anthropic") {
        return Err(format!("Unsupported provider protocol: {kind}"));
    }
    if base_url.is_empty() {
        return Err("Base URL cannot be empty.".to_string());
    }
    if model_id.is_empty() {
        return Err("Model ID cannot be empty.".to_string());
    }

    let id = input
        .id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("ext-{}", uuid::Uuid::new_v4()));

    let mut list = load_stored_providers();
    let entry = StoredProvider {
        id: id.clone(),
        name,
        kind,
        base_url,
        model_id,
    };

    if let Some(pos) = list.iter().position(|p| p.id == id) {
        list[pos] = entry;
    } else {
        list.push(entry);
    }
    save_stored_providers(&list)?;

    if let Some(raw_key) = input.api_key {
        let trimmed_key = raw_key.trim();
        if !trimmed_key.is_empty() {
            set_api_key(&vault_key_for(&id), trimmed_key)?;
        }
    }

    Ok(list_external_providers())
}

pub fn delete_external_provider(id: &str) -> Result<Vec<ExternalAiProvider>, String> {
    let mut list = load_stored_providers();
    list.retain(|p| p.id != id);
    save_stored_providers(&list)?;
    let _ = delete_api_key(&vault_key_for(id));
    Ok(list_external_providers())
}
