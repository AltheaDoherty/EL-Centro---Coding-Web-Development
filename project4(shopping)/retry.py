def retry():
    while True:
        try:
            membership = str(input("Are you a member? Enter Yes (Y) or No (N): "))
            if membership.upper() == "Yes" or membership.upper() == "Y":
                while True:
                    try:
                        membership_id = int(input("Enter your membership ID: "))
                    except ValueError:
                        print("Invalid membership ID. Please enter a valid 4-digit ID.\n")
                        continue

                    if 1000 <= membership_id <= 9999:
                        break
                    print("Invalid membership ID. Please enter a valid 4-digit ID.\n")

                print(f"\nWelcome back! {customer_name}!")
                print(f"You are eligible for free shipping on orders over ${DISCOUNT:.2f}")
                num_books = int(input("\nEnter # of Books Purchased: "))
                shipping_fee = 0.00

            elif membership.upper() == "No" or membership.upper() == "N":
                print(f"\nWelcome, {customer_name}!")
                membership_id = "N/A"
                shipping_fee = 5.00
                num_books = int(input("\nEnter # of Books Purchased: "))
            else:
                print("Invalid input. Please enter Yes (Y) or No (N).\n")