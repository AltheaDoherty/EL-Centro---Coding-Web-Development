#Althea Doherty     October/28/2026
#Shopping Calculator
#Will calculate the total cost of books purchased and apply discounts if applicable.

#Constants
PRICE_PER_BOOK = float(20.00)
SALES_TAX_RATE = float(6.25 / 100)

#Input
print("Welcome to the Shopping Calculator!")
customer_name = input("Enter Your Name: ")
num_books = int(input("Enter # of Books Purchased: "))

#Processing
subTotal = ((num_books) * PRICE_PER_BOOK)
salesTax = (subTotal * SALES_TAX_RATE)
overallTotal = (subTotal + salesTax)

#Output
print("--------------------------------YOUR RECEIPT--------------------------------")
print("Customer Name:", customer_name)
print("Quantity:", num_books)
print(f"Price per Book: ${PRICE_PER_BOOK:.2f}")
print(f"Subtotal: ${subTotal:.2f}")
print(f"Sales Tax (6.25%): ${salesTax:.2f}")
print(f"Total To Pay: ${overallTotal:.2f}")
print(f"\nThank you for shopping with us!")