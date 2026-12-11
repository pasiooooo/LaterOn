; Abstract the two synchronous turns of showPickerOverlay and content-folder-picker.
; One live document/isolated world, one worker issuing unique increasing ids.
; Delivery can be reordered. Installing the receiver succeeds; an open returns
; normally. 'shown' is the last presented request, even if the user later closes it.
(set-logic ALL)
(declare-datatype Slot ((slot (ready Bool) (latest Int) (pending Int) (shown Int))))
(define-fun init () Slot (slot false (- 1) (- 1) (- 1)))
(define-fun invariant ((s Slot)) Bool
  (and (>= (latest s) (- 1))
       (ite (ready s) (and (= (pending s) (- 1)) (= (shown s) (latest s)))
                      (and (= (shown s) (- 1)) (= (pending s) (latest s))))))
(define-fun offer ((s Slot) (id Int)) Slot
  (ite (< id (latest s)) s
       (ite (ready s) (slot true id (- 1) id) (slot false id id (shown s)))))
(define-fun install ((s Slot)) Slot
  (slot true (latest s) (- 1) (ite (>= (pending s) 0) (pending s) (shown s))))
(declare-const s Slot) (declare-const id Int)
(echo "picker: initially no payload or presentation")
(push) (assert (not (invariant init))) (check-sat) (pop)
(echo "picker: an arbitrarily ordered arrival preserves latest presentation or pending payload")
(push) (assert (and (invariant s) (>= id 0) (not (invariant (offer s id))))) (check-sat) (pop)
(echo "picker: installing or reinstalling the consumer preserves the invariant")
(push) (assert (and (invariant s) (not (invariant (install s))))) (check-sat) (pop)
(echo "picker: high-water mark after each offer equals max(previous, candidate)")
(push) (assert (and (invariant s) (>= id 0) (distinct (latest (offer s id)) (ite (> (latest s) id) (latest s) id)))) (check-sat) (pop)
