use super::{Document, Result, check};
use chrono::NaiveDateTime;
use std::collections::{HashMap, HashSet};
use url::{Host, Url};

fn public_url(value: &str) -> bool {
    if !valid_url(value) {
        return false;
    }
    let Ok(url) = Url::parse(value) else {
        return false;
    };
    match url.host() {
        Some(Host::Domain(name)) => {
            let host = name.trim_end_matches('.');
            host.contains('.') && !host.ends_with(".localhost") && !host.ends_with(".local")
        }
        Some(Host::Ipv4(ip)) => public_v4(ip),
        Some(Host::Ipv6(ip)) => ip.to_ipv4_mapped().map_or_else(
            || {
                !ip.is_loopback()
                    && !ip.is_unspecified()
                    && !ip.is_unicast_link_local()
                    && !ip.is_unique_local()
                    && !ip.is_multicast()
            },
            public_v4,
        ),
        None => false,
    }
}
fn public_v4(ip: std::net::Ipv4Addr) -> bool {
    !ip.is_private()
        && !ip.is_loopback()
        && !ip.is_link_local()
        && !ip.is_unspecified()
        && !ip.is_multicast()
        && !ip.is_broadcast()
}
fn valid_value(kind: &str, value: &str) -> bool {
    if !nonempty(value) {
        return false;
    }
    match kind {
        "text" => return true,
        "url" => return valid_url(value),
        _ if valid_url(value) => return true,
        _ => {}
    }
    let bytes = value.as_bytes();
    let drive = bytes.len() > 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && matches!(bytes[2], b'/' | b'\\');
    if !(drive || value.starts_with('/') || value.starts_with(r"\\")) {
        return false;
    }
    let name = value.rsplit(['/', '\\']).next().unwrap_or_default();
    if name.is_empty() || name == "." || name == ".." {
        return false;
    }
    let ext = name
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase())
        .unwrap_or_default();
    match kind {
        "image" => matches!(
            ext.as_str(),
            "png"
                | "jpg"
                | "jpeg"
                | "webp"
                | "gif"
                | "bmp"
                | "svg"
                | "avif"
                | "heic"
                | "tiff"
                | "tif"
        ),
        "video" => matches!(
            ext.as_str(),
            "mp4" | "mkv" | "webm" | "mov" | "avi" | "m4v" | "wmv" | "flv" | "mpg" | "mpeg"
        ),
        "file" => true,
        _ => false,
    }
}
fn valid_url(value: &str) -> bool {
    let Ok(url) = Url::parse(value) else {
        return false;
    };
    matches!(url.scheme(), "http" | "https")
        && url.has_host()
        && url.username().is_empty()
        && url.password().is_none()
        && !value.chars().any(char::is_whitespace)
}
pub(super) fn nonempty(value: &str) -> bool {
    !value.trim().is_empty() && !value.contains('\0')
}
pub(super) fn validate(
    doc: &mut Document,
    previous: Option<&Document>,
    actor: &str,
    at: &str,
) -> Result<()> {
    check(
        nonempty(&doc.id) && nonempty(&doc.title),
        "Identifiant et titre obligatoires",
    )?;
    let template = doc.kind == "template";
    check(
        if template {
            doc.template_id.is_none() && doc.scheduled_at.is_none()
        } else {
            doc.kind == "publication"
        },
        "Type ou lien de modèle invalide",
    )?;
    if let Some(date) = &doc.scheduled_at {
        check(
            date.len() == 16 && NaiveDateTime::parse_from_str(date, "%Y-%m-%dT%H:%M").is_ok(),
            "Date locale invalide",
        )?;
    }
    doc.clear_template_metadata();
    if let Some(icon) = &doc.icon {
        check(valid_value("image", icon), "Icône invalide")?;
    }
    let mut seen = HashSet::new();
    doc.tags = doc
        .tags
        .iter()
        .map(|tag| tag.trim())
        .filter(|tag| !tag.is_empty() && seen.insert(tag.to_lowercase()))
        .map(str::to_owned)
        .collect();
    check(
        doc.tags.len() <= 32
            && doc
                .tags
                .iter()
                .all(|tag| tag.chars().count() <= 48 && nonempty(tag)),
        "Maximum de 32 tags de 48 caractères chacun",
    )?;
    super::graph::dependents(&doc.steps)?;
    super::links::sync(doc, previous)?;
    let previous_steps: HashMap<_, _> = previous
        .into_iter()
        .flat_map(|d| d.steps.iter())
        .map(|s| (&s.id, s))
        .collect();
    let mut publication_started = false;
    for step in &mut doc.steps {
        check(
            nonempty(&step.id) && nonempty(&step.title),
            "Étape sans titre ou identifiant",
        )?;
        check(
            matches!(
                step.channel.as_str(),
                "nexus" | "youtube" | "instagram" | "tiktok" | "other"
            ) && matches!(step.proof_kind.as_str(), "text" | "url"),
            "Canal ou type de preuve invalide",
        )?;
        check(
            !template || step.proof.is_empty(),
            "Preuve interdite sur un modèle",
        )?;
        match step.phase.as_str() {
            "publication" => publication_started = true,
            "preparation" => check(!publication_started, "Préparer avant de publier")?,
            _ => return Err(super::Error::Invalid("Phase invalide")),
        }
        check(
            !step.skipped || (step.optional && !step.done),
            "Seule une étape facultative non validée peut être passée",
        )?;
        let mut fields = HashSet::new();
        for field in &step.fields {
            check(
                nonempty(&field.id) && fields.insert(&field.id) && nonempty(&field.label),
                "Champ sans libellé ou identifiant unique",
            )?;
            check(
                matches!(
                    field.kind.as_str(),
                    "url" | "text" | "video" | "image" | "file"
                ),
                "Type de champ invalide",
            )?;
            check(
                field.max.is_none_or(|max| {
                    max > 0 && max >= field.min && field.values.len() <= max as usize
                }),
                "Maximum de valeurs invalide ou dépassé",
            )?;
            if step.done {
                check(
                    field.values.len() >= field.min as usize
                        && field.values.iter().all(|v| valid_value(&field.kind, v)),
                    "Valeurs manquantes ou invalides",
                )?;
            }
        }
        if step.done || step.skipped {
            check(!template, "Validation interdite sur un modèle")?;
            check(
                step.skipped
                    || step.phase == "preparation"
                    || (nonempty(&step.proof)
                        && (step.proof_kind != "url" || public_url(&step.proof))),
                "Preuve obligatoire ou URL HTTP(S) invalide",
            )?;
            let old = previous_steps.get(&step.id).filter(|s| {
                s.done == step.done
                    && s.skipped == step.skipped
                    && s.proof == step.proof
                    && s.proof_kind == step.proof_kind
                    && s.channel == step.channel
            });
            step.done_by = Some(
                old.and_then(|s| s.done_by.clone())
                    .unwrap_or_else(|| actor.to_owned()),
            );
            step.done_at = Some(
                old.and_then(|s| s.done_at.clone())
                    .unwrap_or_else(|| at.to_owned()),
            );
        } else {
            step.done_by = None;
            step.done_at = None;
        }
    }
    Ok(())
}
