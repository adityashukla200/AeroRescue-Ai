from vision import ClipTracker


def box(x):
    return {"xyxy": [x, 0, x + 10, 10]}


def test_association_is_one_to_one_and_expires():
    t = ClipTracker()
    rows = [box(0), box(50)]
    t.update(0, rows)
    reverse = [box(51), box(1), box(2)]
    t.update(1, reverse)
    assert [b["track_id"] for b in reverse] == [2, 1, 3]
    seen = [box(52)]
    t.update(4, seen)
    assert seen[0]["track_id"] == 2
    fresh = [box(52)]
    t.update(8, fresh)
    assert fresh[0]["track_id"] == 4
    assert t.created == 4
