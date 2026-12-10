#Althea Doherty     October/28/2026 - 
#Shopping Calculator
#Will calculate the total cost of books purchased and apply discounts if applicable.

#Constants
from tkinter import TRUE


PRICE_PER_BOOK = float(20.00)
SALES_TAX_RATE = float(6.25 / 100)
DISCOUNT = float(60.00)

#Input
print("Welcome to the Shopping Calculator!")
customer_name = input("Enter Your Name: ")

membership = str(input("Are you a member? Enter Yes (Y) or No (N): "))

if membership.upper() == "Yes" or membership.upper() == "Y":
    membership_id = int(input("Enter your membership ID: "))
    
    if membership_id >=1000 and membership_id <=9999:
        print(f"\nWelcome back! {customer_name}!")
        print(f"You are eligible for free shipping on orders over ${DISCOUNT:.2f}")
        num_books = int(input("\nEnter # of Books Purchased: "))
        shipping_fee = 0.00
    else:
        print("Invalid membership ID. Please enter a valid 4-digit ID.\n")
        membership_id = int(input("Enter your membership ID: "))

elif membership.upper() == "No" or membership.upper() == "N":
    print(f"\nWelcome, {customer_name}!")
    membership_id = "N/A"
    shipping_fee = 5.00
    num_books = int(input("\nEnter # of Books Purchased: "))
else:
    print("Invalid input. Please enter Yes (Y) or No (N).\n")
    membership: str = input("Are you a member? Enter Yes (Y) or No (N): ")

#Processing
subTotal = ((num_books) * PRICE_PER_BOOK)
salesTax = (subTotal * SALES_TAX_RATE)
overallTotal = (subTotal + salesTax + shipping_fee)
discount = DISCOUNT - subTotal

#Output
print("--------------------------------YOUR RECEIPT--------------------------------")
print("Customer Name:", customer_name, "\tMembership Status:", membership,"\tMembership ID:", membership_id)
print("Quantity:", num_books)
print(f"Price per Book: ${PRICE_PER_BOOK:.2f}")
print(f"Subtotal: ${subTotal:.2f}")
print(f"Sales Tax (6.25%): ${salesTax:.2f}")
if membership_id == True:
    print("\nFree Shipping Applied to Cart!")
elif membership_id == "N/A" and subTotal < DISCOUNT:
    print(f"Shipping Fee: ${shipping_fee:.2f}")
else:
    print(f"Shipping Fee: ${shipping_fee:.2f}")
print(f"\nTotal To Pay: ${overallTotal:.2f}")
print(f"\nThank you for shopping with us, {customer_name}!")
