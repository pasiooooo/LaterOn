; z3 tests/collection-laws.smt2 -- all eight negated obligations must be UNSAT.
(set-logic ALL)
; For one WebDAV record, the comparator orders clock, device string, then
; canonical JSON. Integer ranks embed the order of the strings appearing in
; any one comparison. Equality means equal canonical JSON, not object identity
; or byte-identical serialization of a whole document.
(declare-datatype Rec ((absent) (rec (ts Int) (device Int) (payload Int))))
(define-fun join ((a Rec) (b Rec)) Rec
  (ite (= a absent) b (ite (= b absent) a
    (ite (or (> (ts a) (ts b)) (and (= (ts a) (ts b))
             (or (> (device a) (device b))
                 (and (= (device a) (device b)) (>= (payload a) (payload b)))))) a b))))
(declare-const a Rec) (declare-const b Rec) (declare-const c Rec)
(echo "merge: identity")
(push) (assert (or (distinct (join absent a) a) (distinct (join a absent) a))) (check-sat) (pop)
(echo "merge: idempotence")
(push) (assert (distinct (join a a) a)) (check-sat) (pop)
(echo "merge: commutativity")
(push) (assert (distinct (join a b) (join b a))) (check-sat) (pop)
(echo "merge: associativity")
(push) (assert (distinct (join (join a b) c) (join a (join b c)))) (check-sat) (pop)
(echo "merge: a newer record (including a deletion) dominates an older record")
(push) (assert (and (distinct a absent) (distinct b absent) (> (ts a) (ts b)) (distinct (join a b) a))) (check-sat) (pop)

; A position's membership in the indexed query is a positive expression:
; intersect per-gram lists, union literal and fuzzy candidates, intersect
; across words. For an omitted dense list the implementation substitutes ALL.
; There is no complement. Exact scoring and source selection are separate.
(declare-datatype Expr ((atom (key Int)) (both (andL Expr) (andR Expr)) (either (orL Expr) (orR Expr))))
(declare-fun posted (Int) Bool) (declare-fun omitted (Int) Bool)
(define-fun-rec evalF ((e Expr) (cap Bool)) Bool
  (match e (((atom k) (or (posted k) (and cap (omitted k))))
            ((both l r) (and (evalF l cap) (evalF r cap)))
            ((either l r) (or (evalF l cap) (evalF r cap))))))
(define-fun retains ((e Expr)) Bool (=> (evalF e false) (evalF e true)))
(declare-const k Int) (declare-const l Expr) (declare-const r Expr)
(echo "omission is conservative: posting")
(push) (assert (not (retains (atom k)))) (check-sat) (pop)
(echo "omission is conservative: intersection step")
(push) (assert (and (retains l) (retains r) (not (retains (both l r))))) (check-sat) (pop)
(echo "omission is conservative: union step")
(push) (assert (and (retains l) (retains r) (not (retains (either l r))))) (check-sat) (pop)
