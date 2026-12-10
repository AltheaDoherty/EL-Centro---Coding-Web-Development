# Althea Doherty
# 10\28\26 - 11/4/26
# Shopping Calculator
# Will calculate the total cost of books purchased and apply discounts if applicable.

# -------------------- CONSTANTS --------------------

from tkinter import TRUE

PRICE_PER_BOOK = float(20.00)
SALES_TAX_RATE = float(6.25 / 100)
DISCOUNT = float(60.00)

# -------------------- INPUT --------------------

print("Welcome to the Shopping Calculator!")
customer_name = input("Enter Your Name: ")
# Repeat until user enters valid membership status
while True:
    membership = str(input("Are you a member? Enter Yes (Y) or No (N): "))

    # Member
    if membership.upper() == "YES" or membership.upper() == "Y":
        while True:
            try:
                # Get membership ID
                membership_id = int(input("Enter your membership ID: "))
            except ValueError:
                print("Invalid membership ID. Please enter a valid 4-digit ID.\n")
                continue
            # Check if ID is 4 digits
            if 1000 <= membership_id <= 9999:
                break
            
            print("Invalid membership ID. Please enter a valid 4-digit ID.\n")

        print(f"\nWelcome back! {customer_name}!")
        print(f"You are eligible for free shipping on orders over ${DISCOUNT:.2f}")
        num_books = int(input("\nEnter # of Books Purchased: "))
        SHIPPING = 0.00
        break

    # Non-member
    elif membership.upper() == "NO" or membership.upper() == "N":
        print(f"\nWelcome, {customer_name}!")
        membership_id = "N/A"
        SHIPPING = 5.00
        num_books = int(input("\nEnter # of Books Purchased: "))
        break

    # Invalid entry
    else:
        print("Invalid input. Please enter Yes (Y) or No (N).\n")

# -------------------- PROCESSING --------------------

subTotal = ((num_books) * PRICE_PER_BOOK)
salesTax = (subTotal * SALES_TAX_RATE)
overallTotal = (subTotal + salesTax + SHIPPING)
discount = DISCOUNT - subTotal

# -------------------- OUTPUT --------------------

print("--------------------------------YOUR RECEIPT--------------------------------")
print("Customer Name:", customer_name,
      "\tMembership Status:", membership,
      "\tMembership ID:", membership_id)
print("Quantity:", num_books)
print(f"Price per Book: ${PRICE_PER_BOOK:.2f}")
print(f"Subtotal: ${subTotal:.2f}")
print(f"Sales Tax (6.25%): ${salesTax:.2f}")

# Display shipping information
if membership_id != "N/A":
    print("\nFree Shipping Applied to Cart!")
else:
    print(f"Shipping Fee: ${SHIPPING:.2f}")
print(f"\nTotal To Pay: ${overallTotal:.2f}")
print(f"\nThank you for shopping with us, {customer_name}!")