use super::{Document, Error, Result, Step, check};
use std::collections::{HashMap, HashSet};

/// Build reverse edges and check the whole graph, including pending steps and templates.
pub(super) fn dependents(steps: &[Step]) -> Result<Vec<Vec<usize>>> {
    let mut indices = HashMap::new();
    for (index, step) in steps.iter().enumerate() {
        check(
            indices.insert(&step.id, index).is_none(),
            "Identifiant d’étape en double",
        )?;
    }
    let mut children = vec![vec![]; steps.len()];
    let mut remaining = Vec::with_capacity(steps.len());
    let mut ready = Vec::new();
    for (index, step) in steps.iter().enumerate() {
        let mut seen = HashSet::new();
        for id in &step.depends_on {
            let &parent = indices
                .get(id)
                .ok_or(Error::Invalid("Prérequis introuvable"))?;
            check(
                index != parent,
                "Une étape ne peut pas dépendre d’elle-même",
            )?;
            check(seen.insert(parent), "Prérequis en double")?;
            let source = &steps[parent];
            check(
                step.phase != "preparation" || source.phase != "publication",
                "La préparation ne peut pas dépendre d’une publication",
            )?;
            check(
                !(step.done || step.skipped) || source.done || (source.optional && source.skipped),
                "Prérequis non satisfait",
            )?;
            children[parent].push(index);
        }
        remaining.push(step.depends_on.len());
        if step.depends_on.is_empty() {
            ready.push(index);
        }
    }

    // Topological traversal works even when a prerequisite appears later in the list.
    let mut visited = 0;
    while let Some(index) = ready.pop() {
        visited += 1;
        for &child in &children[index] {
            remaining[child] -= 1;
            if remaining[child] == 0 {
                ready.push(child);
            }
        }
    }
    check(visited == steps.len(), "Cycle dans les dépendances")?;
    Ok(children)
}

impl Document {
    pub fn reopen(&mut self, step_id: &str) -> Result<()> {
        let index = self
            .steps
            .iter()
            .position(|s| s.id == step_id)
            .ok_or(Error::Invalid("Étape absente"))?;
        let children = dependents(&self.steps)?;
        let mut pending = vec![index];
        let mut visited = HashSet::new();
        while let Some(index) = pending.pop() {
            if visited.insert(index) {
                let step = &mut self.steps[index];
                step.done = false;
                step.skipped = false;
                step.done_by = None;
                step.done_at = None;
                pending.extend(&children[index]);
            }
        }
        Ok(())
    }
}
