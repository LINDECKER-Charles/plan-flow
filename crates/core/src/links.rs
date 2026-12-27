use super::{Document, Field, Result, check};
use std::collections::{HashMap, HashSet};

fn contains_link(text: &str, link: &str) -> bool {
    let link = link.trim_end_matches('/');
    text.match_indices(link).any(|(i, _)| {
        let before = text[..i].chars().next_back();
        let after = text[i + link.len()..]
            .trim_start_matches('/')
            .chars()
            .next();
        before.is_none_or(|c| !c.is_alphanumeric() && !"-_/?=".contains(c))
            && after.is_none_or(|c| c.is_whitespace() || ".,;:!?&#)]}>\"'»".contains(c))
    })
}

// A link is written into the local draft only. Existing prose and published evidence stay intact.
fn fill(field: &mut Field, link: &str, old: Option<&str>, completing: bool) -> Result<()> {
    if field.values.iter().any(|v| contains_link(v, link)) {
        return Ok(());
    }
    if let Some(value) = field
        .values
        .iter_mut()
        .find(|value| value.trim().is_empty() || Some(value.as_str()) == old)
    {
        *value = link.to_owned();
    } else if field.values.is_empty() {
        field.values.push(link.to_owned());
    } else if field.kind == "text" {
        field.values[0].push_str("\n\n");
        field.values[0].push_str(link);
    } else if field
        .max
        .is_none_or(|max| field.values.len() < max as usize)
    {
        field.values.push(link.to_owned());
    } else {
        check(
            !completing,
            "Le champ de lien doit contenir l’URL de l’étape source",
        )?;
    }
    Ok(())
}

pub(super) fn sync(doc: &mut Document, previous: Option<&Document>) -> Result<()> {
    let steps: HashMap<_, _> = doc.steps.iter().map(|s| (s.id.as_str(), s)).collect();
    let mut updates = Vec::new();
    for (i, step) in doc.steps.iter().enumerate() {
        if !step.fields.iter().any(|f| f.link_from.is_some()) {
            continue;
        }
        let mut ancestors = HashSet::new();
        let mut queue: Vec<_> = step.depends_on.iter().map(String::as_str).collect();
        while let Some(id) = queue.pop() {
            if ancestors.insert(id)
                && let Some(parent) = steps.get(id)
            {
                queue.extend(parent.depends_on.iter().map(String::as_str));
            }
        }
        let published =
            previous.is_some_and(|doc| doc.steps.iter().any(|s| s.id == step.id && s.done));
        for (j, field) in step.fields.iter().enumerate() {
            let Some(id) = field.link_from.as_deref() else {
                continue;
            };
            let source = steps
                .get(id)
                .ok_or(super::Error::Invalid("Source du lien introuvable"))?;
            check(
                matches!(field.kind.as_str(), "url" | "text")
                    && step.phase == "publication"
                    && source.phase == "publication"
                    && source.proof_kind == "url"
                    && ancestors.contains(id),
                "La source du lien doit être un prérequis de publication avec une preuve URL",
            )?;
            if !source.done || source.proof.is_empty() || step.skipped || (step.done && published) {
                continue;
            }
            let old = previous
                .and_then(|doc| doc.steps.iter().find(|s| s.id == id))
                .map(|s| s.proof.as_str());
            updates.push((i, j, source.proof.clone(), old, step.done));
        }
    }
    for (i, j, link, old, completing) in updates {
        fill(&mut doc.steps[i].fields[j], &link, old, completing)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn link_is_inserted_once_and_never_matches_a_longer_mod_number() {
        let mut field = Field {
            id: "d".into(),
            label: "Description".into(),
            kind: "text".into(),
            min: 1,
            max: Some(1),
            values: vec!["Voir https://example.org/mods/100".into()],
            link_from: Some("nexus".into()),
        };
        let url = "https://example.org/mods/10";
        fill(&mut field, url, None, false).unwrap();
        fill(&mut field, url, None, false).unwrap();
        assert_eq!(
            field.values[0],
            "Voir https://example.org/mods/100\n\nhttps://example.org/mods/10"
        );
        assert!(contains_link("Lire (https://example.org/mods/10/).", url));
    }
    #[test]
    fn fills_transitive_fields_only_from_verified_publications() -> Result<()> {
        let mut doc: Document = serde_json::from_value(serde_json::json!({
            "id":"p","rev":0,"kind":"publication","title":"Test","notes":"",
            "steps":[
             {"id":"a","title":"Nexus","channel":"nexus","proofKind":"url","proof":"https://example.org/mod","done":false,"fields":[]},
             {"id":"b","title":"Vidéo","channel":"youtube","proofKind":"url","proof":"","done":false,"fields":[]},
             {"id":"c","title":"Reel","channel":"instagram","proofKind":"url","proof":"","done":false,
              "fields":[{"id":"caption","label":"Légende","kind":"text","min":1,"max":1,"values":[],"linkFrom":"a"}]}
            ]
        }))?;
        sync(&mut doc, None)?;
        assert!(doc.steps[2].fields[0].values.is_empty());
        doc.steps[0].done = true;
        sync(&mut doc, None)?;
        assert_eq!(doc.steps[2].fields[0].values, ["https://example.org/mod"]);
        doc.steps[2].depends_on.clear();
        assert!(sync(&mut doc, None).is_err());
        Ok(())
    }
}
