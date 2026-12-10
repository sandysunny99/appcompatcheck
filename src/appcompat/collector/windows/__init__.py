"""Windows-only collectors. Each reader returns None (or raises
WindowsOnlyError) on other platforms; parsers are pure and testable anywhere."""


class WindowsOnlyError(RuntimeError):
    """Raised when a Windows-only collector runs on another platform."""
