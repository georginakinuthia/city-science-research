import pytest

from summarise_batch import paired_difference


def test_paired_difference_matches_a_hand_calculation():
    # Gaps are 1, 2, 3: mean 2, standard deviation 1, t(2 df) = 4.3027
    mean, low, high = paired_difference({1: 0, 2: 0, 3: 0}, {1: 1, 2: 2, 3: 3})
    assert mean == 2
    assert (low, high) == pytest.approx((2 - 4.3027 / 3 ** 0.5, 2 + 4.3027 / 3 ** 0.5), abs=1e-3)


def test_one_seed_is_not_enough():
    with pytest.raises(ValueError):
        paired_difference({1: 0}, {1: 1})
