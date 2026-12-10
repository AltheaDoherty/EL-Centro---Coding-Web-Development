
while True:
    try:
        age = int(input("What is your age? "))
        print(f'You will be {age + 1} next year.')
        break
    except ValueError:
        print("Please type in a number")
        