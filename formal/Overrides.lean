import Lean

namespace Overrides

inductive Effect where | allow | deny | draft | approve
  deriving DecidableEq, Repr

structure Rule where
  tool : String
  priority : Option Int
  effect : Option Effect
  deriving DecidableEq

def rank (r : Rule) := r.priority.getD 0

def applies (pattern tool : String) : Bool :=
  pattern == "*" || pattern == tool ||
    (pattern.endsWith ".*" &&
      (let stem := (pattern.dropEnd 2).toString
       tool == stem || tool.startsWith (stem ++ ".")))

/-- Select the earliest rule at the maximum priority among the matching rules. -/
def best : List Rule → Option Rule
  | [] => none
  | r :: rs => match best rs with
    | none => some r
    | some w => if rank r ≥ rank w then some r else some w

theorem best_spec (rs : List Rule) :
    match best rs with
    | none => rs = []
    | some w => w ∈ rs ∧ ∀ r ∈ rs, rank r ≤ rank w := by
  induction rs with
  | nil => rfl
  | cons r rs ih =>
    cases hw : best rs with
    | none =>
      simp [hw] at ih
      subst rs
      simp [best]
    | some w =>
      simp [hw] at ih
      by_cases h : rank r ≥ rank w
      · simp [best, hw, h]
        exact fun item member_ => Int.le_trans (ih.2 item member_) h
      · simp [best, hw, h, ih.1, Int.le_of_lt (Int.lt_of_not_ge h)]
        exact ih.2

theorem tie_prefers_earlier (r w : Rule) (rs : List Rule)
    (hw : best rs = some w) (tie : rank r = rank w) : best (r :: rs) = some r := by
  simp [best, hw, tie]

def decision (rules : List Rule) (tool : String) (enforcing blocked : Bool)
    (fallback : Effect) : Effect :=
  let override := (best (rules.filter (fun r => applies r.tool tool))).bind Rule.effect
  if blocked || override == some .deny then .deny
  else if enforcing then .allow else override.getD fallback

theorem hard_stop (rs : List Rule) (tool : String) (phase : Bool) (fallback : Effect) :
    decision rs tool phase true fallback = .deny := by simp [decision]

theorem selected_denial (rs : List Rule) (tool : String) (phase blocked : Bool)
    (fallback : Effect) (w : Rule)
    (hw : best (rs.filter (fun r => applies r.tool tool)) = some w)
    (hd : w.effect = some .deny) : decision rs tool phase blocked fallback = .deny := by
  simp [decision, hw, hd]

def label : Effect → String
  | .allow => "allow" | .deny => "deny" | .draft => "draft" | .approve => "approve"

def encode (r : Rule) : Lean.Json := Lean.Json.mkObj <|
  [("tool", Lean.toJson r.tool)] ++
  (r.priority.map (fun p => ("priority", Lean.toJson p))).toList ++
  (r.effect.map (fun e => ("effect", Lean.toJson (label e)))).toList

def refund := "billing.issue_refund"

-- Distinguish literal, namespace, unrelated and global patterns, both
-- declaration orders, omitted/negative priorities, ties and missing effects.
def cases : List (List Rule) := [[]] ++ Id.run do
  let mut result := []
  for p in ["billing.*", "*", "billing.reverse_refund"] do
    for q in [none, some (-1 : Int), some 1] do
      for effect in [none, some Effect.allow, some .deny, some .approve] do
        let exact : Rule := ⟨refund, none, some .approve⟩
        let other : Rule := ⟨p, q, effect⟩
        result := [other, exact] :: [exact, other] :: result
  return result

end Overrides

open Overrides in
def main : IO Unit := do
  for rules in cases do
    for phase in [false, true] do
      for blocked in [false, true] do
        let expected := decision rules refund phase blocked .draft
        IO.println (Lean.Json.mkObj [
          ("rules", Lean.toJson (rules.map encode)),
          ("phase", Lean.toJson (if phase then "enforce" else "propose")),
          ("overBudget", Lean.toJson blocked), ("expected", Lean.toJson (label expected))]).compress
