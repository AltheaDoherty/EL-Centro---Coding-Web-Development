# Keep the allowed formats in one place for consistent validation.
BOOK_FORMATS = ("Print Book", "Audio Book", "E-Book")


def _validate_book_format(book_format):
    # Raise an error before a book is created with an unsupported format.
    if book_format not in BOOK_FORMATS:
        raise ValueError(f"book_format must be one of: {', '.join(BOOK_FORMATS)}")


class Book:
    """Represent a book and its format and publication details."""

    def __init__(
        self,
        title,
        price,
        book_format="Print Book",
        author=None,
        publisher=None,
        publication_year=None
    ):
        # Use Print Book when no format is provided.
        _validate_book_format(book_format)
        self.title = title
        self.price = price
        self.book_format = book_format
        self.author = author
        self.publisher = publisher
        self.publication_year = publication_year