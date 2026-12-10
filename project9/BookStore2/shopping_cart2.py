
#shopping cart
from book2 import Book #importing Book class from Book file

#constants w/in file
TAX_RATE = 0.0625
DISCOUNT_RATE = 0.10
DISCOUNT_THRESHOLD = 100
FREE_SHIPPING_THRESHOLD = 60
SHIPPING_FEE = 5.00

#function of the menu w/ options
def show_menu(books):
    print("\n------ TECHNOLOGY BOOKSTORE MENU -------")
    for option, book in books.items(): #list of books
        print(f"{option}. {book.title} — ${book.price:.2f}") #print the book title and price
    print("7. Remove books from cart")
    print("8. View cart")
    print("9. Checkout")
    print("10. Exit")

#function of calculating the subtotal
def calculate_subtotal(cart):
    subtotal = 0

    for book, quantity in cart.items(): #loop of the books for the price in the cart
        subtotal += book.price * quantity #add the price/quantity to the subtotal

    return subtotal #return the result

#function of adding books to the cart
def add_to_cart(books, cart, option):
    print("\n########################")
    book = books[option] #variable books = to the books choose
    print(f"Selected: {book.title} (${book.price:.2f} each)") #print the book title and price

    try: #attempt to enter the quanity
        quantity = int(input("How many copies would you like to add? "))
    except ValueError: #if whole number is not entered return
        print("Please enter a whole number.")
        return #attempt again

    if quantity <= 0: #if the number of books is less than zero
        print("Please enter a quantity greater than zero.") #zero books not allowed
        return #return the result

    #list books in the cart and the number
    cart[book] = cart.get(book, 0) + quantity
    if quantity == 1:#when book is added to cart (1)
        print(f"Added {quantity} copy to your cart.")
    else: #when more than 1 copy added to cart
        print(f"Added {quantity} copies to your cart.")
    pause()

#function of the removing items from the cart
def remove_from_cart(cart):
    if not cart: #if there is no books in cart
        print("Your cart is empty. There are no books to remove.")
        pause()
        return
    #empty list of books
    removable_books = {}
    print("\n------ BOOKS IN YOUR CART ------")
    #loop of option choosen with the books and counting the number of books in cart
    for option_number, (book, quantity) in enumerate(cart.items(), start=1):
        removable_books[str(option_number)] = book #removing books and how many
        print(
            f"{option_number}. {book.title} — ${book.price:.2f} each " #printing the option, book title, for the price and amount wanted
            f"(quantity: {quantity})"
        )
    print("X. Return to the main menu")

    #removing books from the cart
    remove_choice = input("Select a book to remove: ").strip().lower() #select what book to delete
    if remove_choice == "x": #number of books to remove from cart
        return
    if remove_choice not in removable_books: #choosing option that is not available 
        print("That is not a valid book option.")
        pause()
        return #return to menu

    #choosing what book to remove from the cart
    selected_book = removable_books[remove_choice] #selected the book to remove
    available_quantity = cart[selected_book] #how many books do you want to remove
    if available_quantity == 1: #when 1 copy vs multiple copies
        print(f"You have {available_quantity} copy of {selected_book.title}.")
    else:
        print(f"You have {available_quantity} copies of {selected_book.title}.")

    try: #attempt to remove the number of books
        quantity_to_remove = int(input("How many copies would you like to remove? "))
    except ValueError: #there needs to be a whole number of books
        print("Please enter a whole number.")
        return #return to menu

    #if you want to remove books but choose 0
    if quantity_to_remove <= 0:
        print("Please enter a quantity greater than zero.")
    elif quantity_to_remove > available_quantity: #number of books you canb remove
        print(f"You can remove up to {available_quantity} copies.")
    elif quantity_to_remove == available_quantity: #books removed from cart
        del cart[selected_book] #deleteing the books
        print(f"Removed all copies of {selected_book.title}.") #printing books removed
    else:
        cart[selected_book] -= quantity_to_remove #if want to remove the books
        if quantity_to_remove == 1: #remove one book
            print(f"Removed {quantity_to_remove} copy of {selected_book.title}.")
        else: #remove multiple books
            print(f"Removed {quantity_to_remove} copies of {selected_book.title}.")
    pause()
#how to see what is in your cart
def view_cart(cart):
    if not cart:#when there is nothing in the cart
        print("\nYour cart is empty.")
        return 
#show there is books in cart show the price, books, and quantity
    print("\n--------- YOUR CART ---------")
    for book, quantity in cart.items(): #loop of the books in cart
        line_total = book.price * quantity #price of everything
        print(f"{book.title} x {quantity}: ${line_total:.2f}") #showing how much it is
    print("-----------------------------")
    print(f"Current subtotal: ${calculate_subtotal(cart):.2f}")
#function to show the customers name
def checkout(customer_name, cart):
    if not cart: #when there is nothing in cart, it can not show name
        print("\nYour cart is empty. Add at least one book before checkout.")
        pause()
        return False #leave loop

    view_cart(cart) #show nothing in cart
    answer = input("Would you like to complete your purchase? (yes/no): ").strip().lower() #asking to leave

#if user wants to leave
    if answer == "yes":
        subtotal = calculate_subtotal(cart)
        # Only print books count toward discount and free-shipping thresholds.
        print_books = {
            book: quantity
            for book, quantity in cart.items()
            if book.book_format == "Print Book"
        }
        print_subtotal = calculate_subtotal(print_books)
        # Apply the 10% discount only when the print-book subtotal exceeds $100.
        if print_subtotal > DISCOUNT_THRESHOLD:
            discount = print_subtotal * DISCOUNT_RATE
        else: #if not met, no discount
            discount = 0
        discounted_subtotal = subtotal - discount #subtract the discount from the total
        tax = discounted_subtotal * TAX_RATE #add in the tax rate
        # Charge shipping only for print books; their subtotal must exceed $60 for free shipping.
        if print_books and print_subtotal <= FREE_SHIPPING_THRESHOLD:
            shipping = SHIPPING_FEE #varable shipping is = to constant
        else:
            shipping = 0
        final_total = discounted_subtotal + tax + shipping #adding up the total

        print("\n--------- YOUR RECEIPT ---------")#showing the recipt for the customer
        print(f"Customer: {customer_name}") #name
        for book, quantity in cart.items(): #number books at the price
            line_total = book.price * quantity
            print(f"{book.title} x {quantity}: ${line_total:.2f}")

        print("--------------------------------")
        print(f"Subtotal: ${subtotal:.2f}") #the total before
        if discount > 0: #when discount is recived
            print(f"Discount: -${discount:.2f}")
            print(f"Subtotal after discount: ${discounted_subtotal:.2f}")
        print(f"Sales tax: ${tax:.2f}") #tax added
        print(f"Shipping: ${shipping:.2f}") #shipping price
        print(f"Final total: ${final_total:.2f}") #total of all books in cart, etc
        print("\nThank you for shopping with us!")
        return True
    elif answer == "no": #if they want to go back to the menu
        print("Returning to the menu.")
    else: #to leave the store
        print("Please enter yes or no.")
    pause()
#are you sure you want to leave
def confirm_exit():
    answer = input("Do you really want to cancel your purchase? (yes/no): ").strip().lower()
    if answer == "yes": #yes I want to 
        print("Your purchase was canceled. Goodbye!")
        return True #leave loop and cancel purchase
    if answer == "no": #if no then go back to cart
        print("Your purchase will continue.")
    else: #you need to answer
        print("Please enter yes or no.")
    return False

def pause(): #function to load the next sequence of options
    input("Press Enter to continue...")


#---------------------------------------------------------------------------------------------------
#Main program
#books you can purchase - dictionary
books = {
    "1": Book("Python for Beginners", 15.00, book_format="Print Book"),
    "2": Book("HTML and CSS", 10.00, book_format="Print Book"),
    "3": Book("The Linux Command Line", 20.00, book_format="Print Book"),
    "4": Book("Introducing C++ (2nd Edition)", 8.99, book_format="Audio Book"),
    "5": Book("Java Programming", 11.99, book_format="E-Book"),
    "6": Book("Coding with AI Assistant", 50.00, book_format="E-Book")
}
cart = {} #empty list to store books
#asking who the customer is
customer_name = input("Enter your name: ").strip()
print(f"\nWELCOME TO THE SHOPPING CALCULATOR, {customer_name}!") #welcoming them to the store

while True: #show the menu
    show_menu(books)
    choice = input("\nSelect a menu option: ").strip() #picking options from the menu

    match choice: #matching the users choice to options
        case option if option in books:
            add_to_cart(books, cart, option) #adding the books in the cart
        case "7": #when option 7
            remove_from_cart(cart) #remove books from the cart
        case "8": #when option 8
            view_cart(cart) #show the cart
            pause() #loading
        case "9": #checking out
            if checkout(customer_name, cart):
                break #end loop
        case "10": #leaving the store
            if confirm_exit():
                break
        case _: #entering nothing or different options
            print("Invalid option. Please try again.")




