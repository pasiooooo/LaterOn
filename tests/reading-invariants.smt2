; Run: z3 tests/reading-invariants.smt2. Every negated obligation is UNSAT.
; Finite histories grow by snoc. Uninterpreted Id models equality of persisted
; string IDs; Row is an arbitrary input row, not a numeric position bound.
(set-logic ALL)
(declare-sort Id 0)
(declare-const q Id)
(declare-const k Id)
(declare-datatype Keys ((none) (insert (older Keys) (lastKey Id))))
(define-sort KeySet () (Array Id Bool))
(define-fun-rec seen ((xs Keys) (key Id)) Bool
  (ite (= xs none) false (or (= (lastKey xs) key) (seen (older xs) key))))
(define-fun-rec indexed ((xs Keys)) KeySet
  (ite (= xs none) ((as const KeySet) false) (store (indexed (older xs)) (lastKey xs) true)))
(declare-const xs Keys)
(echo "membership: empty")
(push)
(assert (distinct (select (indexed none) q) (seen none q)))
(check-sat)
(pop)
(echo "membership: arbitrary extension, including repeated keys")
(push)
(assert (= (select (indexed xs) q) (seen xs q))) ; induction hypothesis for q
(assert (distinct (select (indexed (insert xs k)) q) (seen (insert xs k) q)))
(check-sat)
(pop)

; Reference: scan the list for the requested project. Implementation model:
; push each row into its owner's bucket; eligibility is arbitrary, so this
; covers both all members and the stable reading-status subsequence.
(declare-sort Row 0)
(declare-fun owner (Row) Id)
(declare-fun eligible (Row) Bool)
(declare-datatype Rows ((empty) (snoc (prefix Rows) (lastRow Row))))
(define-sort Buckets () (Array Id Rows))
(define-fun-rec scan ((rows Rows) (id Id)) Rows
  (ite (= rows empty) empty
    (let ((prior (scan (prefix rows) id)) (r (lastRow rows)))
      (ite (and (= (owner r) id) (eligible r)) (snoc prior r) prior))))
(define-fun-rec bucket ((rows Rows)) Buckets
  (ite (= rows empty) ((as const Buckets) empty)
    (let ((m (bucket (prefix rows))) (r (lastRow rows)))
      (ite (eligible r) (store m (owner r) (snoc (select m (owner r)) r)) m))))
(declare-const rows Rows)
(declare-const r Row)
(echo "stable grouping: empty")
(push)
(assert (distinct (select (bucket empty) q) (scan empty q)))
(check-sat)
(pop)
(echo "stable grouping: arbitrary next row")
(push)
(assert (= (select (bucket rows) q) (scan rows q)))
(assert (distinct (select (bucket (snoc rows r)) q) (scan (snoc rows r) q)))
(check-sat)
(pop)

; Publication tags are monotone and never reused; blocks are immutable for a
; given tag. A completed read accepts only equal start and end tags. This is
; a statement about the protocol, not a proof of IndexedDB or the scheduler.
(declare-const start Int)
(declare-const block Int)
(declare-const finish Int)
(echo "accepted read: no intervening generation")
(push)
(assert (and (<= start block) (<= block finish) (= start finish) (distinct block start)))
(check-sat)
(pop)
