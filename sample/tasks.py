#!/usr/bin/env python3
"""Tiny task utilities — a sample project for Agent Hub remote sessions."""


def fizzbuzz(n: int) -> list[str]:
    """Classic fizzbuzz; the current implementation is intentionally naive."""
    out: list[str] = []
    for i in range(1, n + 1):
        if i % 15 == 0:
            out.append("FizzBuzz")
        elif i % 3 == 0:
            out.append("Fizz")
        elif i % 5 == 0:
            out.append("Buzz")
        else:
            out.append(str(i))
    return out


def slugify(text: str) -> str:
    """Lowercase, replace spaces with dashes, strip punctuation.

    Known edge cases (a good task for Codex): multiple spaces, leading/trailing
    dashes, non-ASCII input.
    """
    return text.lower().replace(" ", "-")


if __name__ == "__main__":
    print(" ".join(fizzbuzz(15)))
    print(slugify("Agent Hub Remote Sessions"))
